import { Injectable } from "@nestjs/common";
import type { AgreementRecord } from "@contracting/infrastructure/mappers/agreement.mapper";
import type { AgreementContent } from "@shared/types/agreement-content";
import { AgreementScheduleBDataService } from "./agreement-schedule-b-data.service";
// Single source of truth for the rate AND the rounding. This file used to
// hardcode 0.18 and round GST to whole rupees while billing charged the
// paise-rounded figure, so the signed agreement could state a number the
// franchisee was never actually charged.
import { GST_RATE, applyGstToFranchiseFee } from "@billing/application/services/gst.util";

const GST_RATE_LABEL = `${Math.round(GST_RATE * 100)}% GST`;

// Franchisor (constant) details for the parties/testimonium blocks.
const FRANCHISOR_NAME = "IDEAL PLAY ABACUS INDIA PVT LTD.";
const FRANCHISOR_REGISTERED_ADDRESS =
  "Old No. 20, New No. 14, Thiru Vi Ka 3rd Street, Royapettah High Road, Mylapore, Chennai - 600 004";

// Values not (yet) captured per-agreement in the data model. Centralised here
// so they are trivial to wire to a real source (program config / new column)
// later. See plan note "registration-charge & L1-vs-L2 royalty".
const DEFAULT_REGISTRATION_CHARGES = 1770;
const FRANCHISOR_BANK_ACCOUNT = "920030004802464";
const DEFAULT_SALES_QUOTA = 75000;

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function formatMoney(value: number): string {
  return Number(value || 0).toLocaleString("en-IN");
}

function buildGstClause(fee: number, gstInclusive: boolean): string {
  if (!fee || fee <= 0) return "";
  if (gstInclusive) return `(inclusive of ${GST_RATE_LABEL})`;
  // Same helper billing charges with, so the clause and the invoice agree.
  const { gst, payable } = applyGstToFranchiseFee(fee, false);
  return `plus ${GST_RATE_LABEL} (₹${formatMoney(gst)} extra, ₹${formatMoney(payable)} total payable)`;
}

/** Replace `{token}` occurrences from a flat, pre-formatted string dictionary. Unknown tokens are left intact. */
function replacePlaceholders(
  text: string,
  tokens: Record<string, string>,
): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(tokens, key) ? tokens[key] : match,
  );
}

/**
 * Resolves a program agreement TEMPLATE (clause text with `{token}`
 * placeholders) into a fully-resolved {@link AgreementContent} for a specific
 * agreement — the immutable document frozen onto the agreement at signing.
 *
 * Dynamic values are sourced by reusing {@link AgreementScheduleBDataService},
 * which already resolves franchisee/centre identity, dates, fee + GST, tenure,
 * and the per-level royalty split from the agreement's own (immutable) terms.
 */
@Injectable()
export class AgreementContentResolverService {
  constructor(private readonly scheduleB: AgreementScheduleBDataService) {}

  async resolve(
    template: AgreementContent,
    agreement: AgreementRecord,
  ): Promise<AgreementContent> {
    const tokens = await this.buildTokens(agreement);
    return {
      title: replacePlaceholders(template.title ?? "", tokens),
      description: replacePlaceholders(template.description ?? "", tokens),
      sections: [...(template.sections ?? [])]
        .sort((a, b) => a.order - b.order)
        .map((section) => ({
          ...section,
          title: replacePlaceholders(section.title ?? "", tokens),
          description:
            section.description != null
              ? replacePlaceholders(section.description, tokens)
              : section.description,
          points: (section.points ?? []).map((point) => ({
            ...point,
            text: replacePlaceholders(point.text ?? "", tokens),
          })),
        })),
    };
  }

  /** Build the flat {token} -> resolved string dictionary for an agreement. */
  private async buildTokens(
    agreement: AgreementRecord,
  ): Promise<Record<string, string>> {
    const v = await this.scheduleB.build(agreement);

    const tenureMonths = v.tenureMonths;
    const tenureYears = Math.max(1, Math.round(tenureMonths / 12));

    const signing = agreement.dateOfSigning ?? agreement.createdAt ?? null;
    const validTill =
      agreement.expiresAt != null
        ? formatDate(agreement.expiresAt)
        : signing
          ? formatDate(addMonths(new Date(signing), tenureMonths))
          : "-";

    const gstClause = buildGstClause(v.franchiseFee, v.gstFranchiseFee);

    return {
      // Parties / identity
      franchisorName: FRANCHISOR_NAME,
      franchisorAddress: FRANCHISOR_REGISTERED_ADDRESS,
      franchiseeName: v.franchiseeName,
      franchiseeAddress: v.franchiseeAddress,
      centreName: v.centreName,
      centreAddress: v.centreAddress,
      // Dates / term
      effectiveDate: v.effectiveDate,
      validTill,
      tenureMonths: String(tenureMonths),
      tenureYears: String(tenureYears),
      // Fees
      franchiseFee: formatMoney(v.franchiseFee),
      renewalFee: formatMoney(v.franchiseFee),
      gstClause,
      registrationCharges: formatMoney(DEFAULT_REGISTRATION_CHARGES),
      materialChargePerLevel: formatMoney(v.materialCost),
      // Royalty break-up — Level 1
      l1TermFee: formatMoney(v.level1.termFees),
      l1FranchiseeShare: formatMoney(v.level1.franchiseShare),
      l1CiShare: formatMoney(v.level1.ciShare),
      l1IpaShare: formatMoney(v.level1.ipaShare),
      // Royalty break-up — Level 2 onwards
      l2TermFee: formatMoney(v.level2.termFees),
      l2FranchiseeShare: formatMoney(v.level2.franchiseShare),
      l2CiShare: formatMoney(v.level2.ciShare),
      l2IpaShare: formatMoney(v.level2.ipaShare),
      targetRoyalty: formatMoney(v.level1.ipaShare + v.level2.ipaShare),
      // Renewal recital — references the (same-centre) prior term. Prior dates
      // approximate to this agreement's term; refine by loading the prior
      // agreement via metadata.renewalOfAgreementId if exact dates are needed.
      priorCentre: v.centreName,
      priorAgreementDate: v.effectiveDate,
      priorAgreementExpiry: validTill,
      // Renewal apportionment block (per-level shares = per-month share x months).
      royaltyPerChild: formatMoney(Number(agreement.royalty ?? 0)),
      materialCostPerLevel: formatMoney(v.materialCost),
      franchiseeShareFourMonth: formatMoney(v.level1.franchiseShare),
      franchiseeShareThreeMonth: formatMoney(v.level2.franchiseShare),
      instructorShareFourMonth: formatMoney(v.level1.ciShare),
      instructorShareThreeMonth: formatMoney(v.level2.ciShare),
      franchisorAdminFourMonth: formatMoney(v.level1.ipaShare),
      franchisorAdminThreeMonth: formatMoney(v.level2.ipaShare),
      bankAccountNo: FRANCHISOR_BANK_ACCOUNT,
      quarterlySalesQuota: formatMoney(DEFAULT_SALES_QUOTA),
    };
  }
}
