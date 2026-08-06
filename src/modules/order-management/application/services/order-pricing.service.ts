import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { ErrorException } from "@shared/errors/error-exception";
import { InventoryCategory } from "@shared/enums/inventory-category.enum";
import { FranchiseNetworkService } from "@franchise-network/application/services/franchise-network.service";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { COURSE_INSTRUCTOR_READER, type CourseInstructorReader } from "@course-instructor/index-contracts";
import { CITrainingRepository } from "@ci-training/infrastructure/repositories/ci-training.repository";
import { InventoryCITrainingLevelTemplateRepository } from "@inventory-management/infrastructure/repositories/inventory-ci-training-level-template.repository";
import { InventoryLevelTemplateRepository } from "@inventory-management/infrastructure/repositories/inventory-level-template.repository";
import { ProgramKitRepository } from "@inventory-management/infrastructure/repositories/program-kit.repository";
import { FranchiseProgramKitRepository } from "@inventory-management/infrastructure/repositories/franchise-program-kit.repository";
import { InventoryItemRepository } from "@inventory-management/infrastructure/repositories/inventory-item.repository";
import { StreamRepository } from "@academic-catalog/infrastructure/repositories/stream.repository";
import { FranchiseKitService } from "@inventory-management/application/services/franchise-kit.service";
import { AgreementsService } from "@contracting/application/services/agreements.service";
// Shared with billing and the agreement PDF so a GST_RATE change cannot
// desynchronise order lines from contract fees.
import { GST_RATE } from "@billing/application/services/gst.util";

@Injectable()
export class OrderPricingService {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly levels: LevelRepository,
    private readonly students: StudentRepository,
    @Inject(COURSE_INSTRUCTOR_READER)
    private readonly instructors: CourseInstructorReader,
    private readonly ciTrainings: CITrainingRepository,
    private readonly ciLevelTemplates: InventoryCITrainingLevelTemplateRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly franchiseProgramKits: FranchiseProgramKitRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly streams: StreamRepository,
    private readonly franchiseKit: FranchiseKitService,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
  ) {}

  private async getSelectedProgramKits(
    franchiseId: string,
    programIds: number[],
    agreementIdByProgramId: Map<number, number | null>,
  ) {
    const selectedByProgramId = new Map<
      number,
      Array<{
        inventoryItemId: number;
        quantity: number;
        name: string;
        category: string | null;
      }>
    >();

    if (programIds.length === 0) return selectedByProgramId;

    const programKits =
      await this.programKits.findActiveProgramKitsWithItem(programIds);
    if (programKits.length === 0) return selectedByProgramId;

    // Group active program kits by program so each program resolves against
    // its own agreement (a single preview can span multiple programs).
    const kitsByProgramId = new Map<number, typeof programKits>();
    for (const kit of programKits) {
      const bucket = kitsByProgramId.get(kit.programId) ?? [];
      bucket.push(kit);
      kitsByProgramId.set(kit.programId, bucket);
    }

    await Promise.all(
      [...kitsByProgramId.entries()].map(async ([programId, kits]) => {
        const agreementId = agreementIdByProgramId.get(programId) ?? null;
        const selections =
          await this.franchiseProgramKits.findEffectiveSelections(
            franchiseId,
            kits.map((kit) => kit.id),
            agreementId,
          );
        const quantityByProgramKitId = new Map(
          selections.map((row) => [row.programKitId, row.quantity]),
        );

        const bucket: Array<{
          inventoryItemId: number;
          quantity: number;
          name: string;
          category: string | null;
        }> = [];
        for (const kit of kits) {
          if (!quantityByProgramKitId.has(kit.id)) continue;
          const quantity = Math.max(
            1,
            Number(
              quantityByProgramKitId.get(kit.id) ?? kit.defaultQuantity ?? 1,
            ),
          );
          bucket.push({
            inventoryItemId: kit.inventoryItemId,
            quantity,
            name:
              (kit as any).inventoryItem?.name ?? `Item ${kit.inventoryItemId}`,
            category: (kit as any).inventoryItem?.category ?? null,
          });
        }
        if (bucket.length) selectedByProgramId.set(programId, bucket);
      }),
    );

    return selectedByProgramId;
  }

  async previewForStudents(
    studentIds: number[],
    franchiseId: string,
    options?: { excludeKitItems?: boolean },
  ) {
    if (!studentIds?.length) {
      throw new ErrorException("BAD_REQUEST", "studentIds required");
    }

    const uniqueIds = [...new Set(studentIds)];
    const rows = await this.students.findByIds(uniqueIds);
    if (rows.length !== uniqueIds.length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }

    const byId = new Map(rows.map((row) => [row.id, row]));
    const students = studentIds.map((id) => {
      const student = byId.get(id);
      if (!student) throw new ErrorException("STUDENT_NOT_FOUND");
      if (student.franchiseId !== franchiseId) {
        throw new ErrorException("FORBIDDEN", "Student not in franchise");
      }
      return student;
    });

    const uniqueLevelIds = [...new Set(students.map((s) => s.levelId))];
    const levelRows = await this.levels.findByIds(uniqueLevelIds);
    const levelById = new Map(levelRows.map((l) => [l.id, l]));

    const termsCache = new Map<number, any>();
    const uniqueProgramIds = [...new Set(students.map((s) => s.programId))];
    await Promise.all(
      uniqueProgramIds.map(async (programId) => {
        const terms =
          await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(
            franchiseId,
            programId,
          );
        if (!terms)
          throw new ErrorException(
            "BAD_REQUEST",
            `No signed agreement terms for program ${programId}`,
          );
        termsCache.set(programId, terms);
      }),
    );

    const levelTemplates =
      await this.levelTemplates.findByLevelIdsWithItem(uniqueLevelIds);
    const templatesByLevelId = new Map<number, any[]>();
    for (const template of levelTemplates) {
      const bucket = templatesByLevelId.get(template.levelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.levelId, bucket);
    }

    const studentBreakdown: Array<{
      studentId: number;
      studentName: string;
      programId: number;
      agreementId: number | null;
      levelId: number;
      levelName: string;
      levelCode: string;
      isFirstLevel: boolean;
      durationInMonths: number;
      royalty: number;
      royaltyGst: number;
      materialCost: number;
      materialCostGst: number;
      kitCost: number;
      kitCostGst: number;
      totalPrice: number;
    }> = [];

    const roundPaise = (n: number) => Math.round(n * 100) / 100;

    for (const student of students) {
      const level = levelById.get(student.levelId);
      if (!level) throw new ErrorException("NOT_FOUND", "Level not found");
      const terms = termsCache.get(student.programId)!;

      const isFirstLevel = level.displayOrder === 1;
      const durationInMonths = Math.max(1, Number(level.durationInMonths ?? 1));

      // Royalty: gstRoyalty=false → add 18% surcharge; gstRoyalty=true → already inclusive.
      const royaltyNet = Number(terms.royalty ?? 0) * durationInMonths;
      const royaltyGst =
        terms.gstRoyalty === false ? roundPaise(royaltyNet * GST_RATE) : 0;
      const royalty = roundPaise(royaltyNet + royaltyGst);

      // Material cost: gstMaterialCost=false → add 18% surcharge for materials only.
      const materialCostNet = Number(terms.materialCost ?? 0);
      const materialCostGst =
        terms.gstMaterialCost === false
          ? roundPaise(materialCostNet * GST_RATE)
          : 0;
      const materialCost = roundPaise(materialCostNet + materialCostGst);

      // Kit cost: NEVER attracts GST per business rule, regardless of gstMaterialCost.
      // (Historical bug: prior code multiplied kitCost by 1.18 when gstMaterialCost=false.)
      const kitCostNet = options?.excludeKitItems
        ? 0
        : isFirstLevel
          ? Number(terms.kitCost ?? 0)
          : 0;
      const kitCostGst = 0;
      const kitCost = roundPaise(kitCostNet);

      studentBreakdown.push({
        studentId: student.id,
        studentName: student.name,
        programId: student.programId,
        agreementId: terms.id ?? null,
        levelId: student.levelId,
        levelName: level.name,
        levelCode: level.code,
        isFirstLevel,
        durationInMonths,
        royalty,
        royaltyGst,
        materialCost,
        materialCostGst,
        kitCost,
        kitCostGst,
        totalPrice: roundPaise(royalty + materialCost + kitCost),
      });
    }

    const totalAmount = studentBreakdown.reduce(
      (sum, s) => sum + s.totalPrice,
      0,
    );
    const priceByStudentId = new Map(
      studentBreakdown.map((row) => [row.studentId, row.totalPrice]),
    );
    const breakdownByStudentId = new Map(
      studentBreakdown.map((row) => [row.studentId, row]),
    );

    const firstLevelProgramIds = [
      ...new Set(
        studentBreakdown
          .filter((row) => row.isFirstLevel)
          .map((row) => row.programId),
      ),
    ];
    const agreementIdByProgramId = new Map<number, number | null>();
    for (const row of studentBreakdown) {
      if (!agreementIdByProgramId.has(row.programId)) {
        agreementIdByProgramId.set(row.programId, row.agreementId ?? null);
      }
    }

    const selectedKitsByProgramId = await this.getSelectedProgramKits(
      franchiseId,
      firstLevelProgramIds,
      agreementIdByProgramId,
    );

    const lines: Array<{
      code: string;
      description: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
      studentId?: number;
      inventoryItemId?: number;
      itemType?: "LEVEL" | "KIT" | "FEE";
    }> = [];

    for (const student of students) {
      const breakdown = breakdownByStudentId.get(student.id);
      if (!breakdown) continue;

      const levelItems = (templatesByLevelId.get(student.levelId) ?? []).map(
        (template) => ({
          inventoryItemId: template.inventoryItemId,
          quantity: Math.max(1, Number(template.defaultQuantity ?? 1)),
          name:
            (template as any).inventoryItem?.name ??
            `Item ${template.inventoryItemId}`,
          itemType: "LEVEL" as const,
        }),
      );
      const kitItems =
        !options?.excludeKitItems && breakdown.isFirstLevel
          ? (selectedKitsByProgramId.get(student.programId) ?? []).map(
              (kit) => ({
                inventoryItemId: kit.inventoryItemId,
                quantity: Math.max(1, Number(kit.quantity ?? 1)),
                name: kit.name,
                itemType: "KIT" as const,
              }),
            )
          : [];

      const orderableItems = [...levelItems, ...kitItems];
      if (orderableItems.length === 0) {
        lines.push({
          code: "PROGRAM_FEES",
          description: `${student.name} - Program Fees`,
          quantity: 1,
          unitPrice: Number(priceByStudentId.get(student.id) ?? 0),
          totalPrice: Number(priceByStudentId.get(student.id) ?? 0),
          studentId: student.id,
          itemType: "FEE",
        });
        continue;
      }

      let priced = false;
      for (const item of orderableItems) {
        const studentPrice = Number(priceByStudentId.get(student.id) ?? 0);
        const unitPrice = priced ? 0 : studentPrice;
        const totalPrice = priced ? 0 : studentPrice;
        priced = true;
        lines.push({
          code: item.itemType === "KIT" ? "KIT_ITEM" : "LEVEL_ITEM",
          description: `${student.name} - ${item.name}`,
          quantity: item.quantity,
          unitPrice,
          totalPrice,
          studentId: student.id,
          inventoryItemId: item.inventoryItemId,
          itemType: item.itemType,
        });
      }
    }

    const first = studentBreakdown[0];
    return {
      franchiseId,
      programId: first?.programId ?? 0,
      levelId: first?.levelId ?? 0,
      isFirstLevel: first?.isFirstLevel ?? false,
      students: studentBreakdown,
      lines,
      totalAmount,
    };
  }

  async previewForInstructors(
    instructorIds: number[],
    franchiseId: string,
  ): Promise<{
    franchiseId: string;
    instructorIds: number[];
    lines: Array<{
      code: string;
      description: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
      instructorId?: number;
    }>;
    totalAmount: number;
    instructorGroups: Array<{
      instructorId: number;
      name: string;
      instructorCode: string;
      items: Array<{ name: string; quantity: number }>;
    }>;
  }> {
    if (!instructorIds?.length) {
      throw new ErrorException("BAD_REQUEST", "instructorIds required");
    }

    const uniqueIds = [...new Set(instructorIds)];
    const instructors = await this.instructors.findByIds(uniqueIds);

    if (instructors.length !== uniqueIds.length) {
      throw new ErrorException(
        "NOT_FOUND",
        "One or more instructors not found",
      );
    }
    if (instructors.some((ci) => ci.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Instructor not in franchise");
    }

    const instructorById = new Map(instructors.map((i) => [i.id, i]));

    const activeTrainings =
      await this.ciTrainings.findActiveByInstructorIds(uniqueIds);
    const eligibleTrainings = activeTrainings.filter(
      (t) => !t.materialsOrdered,
    );

    const activeByInstructor = new Map<number, any>();
    for (const training of eligibleTrainings) {
      activeByInstructor.set(training.instructorId, training);
    }

    const activeLevelIds = [
      ...new Set(eligibleTrainings.map((t) => t.trainingLevelId)),
    ];
    const templates =
      await this.ciLevelTemplates.findByTrainingLevelIdsWithItem(
        activeLevelIds,
      );

    const templatesByLevelId = new Map<number, any[]>();
    for (const template of templates) {
      const bucket = templatesByLevelId.get(template.ciTrainingLevelId) ?? [];
      bucket.push(template);
      templatesByLevelId.set(template.ciTrainingLevelId, bucket);
    }

    const lines: Array<{
      code: string;
      description: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
      instructorId?: number;
    }> = [];

    for (const id of uniqueIds) {
      const activeTraining = activeByInstructor.get(id);
      if (!activeTraining) continue;
      for (const template of templatesByLevelId.get(
        activeTraining.trainingLevelId,
      ) ?? []) {
        const qty = Math.max(1, Number(template.defaultQuantity ?? 1));
        lines.push({
          code: "CI_MATERIALS",
          description:
            (template as any).inventoryItem?.name ??
            `Item ${template.inventoryItemId}`,
          quantity: qty,
          unitPrice: 0,
          totalPrice: 0,
          instructorId: id,
        });
      }
    }

    const instructorGroups: Array<{
      instructorId: number;
      name: string;
      instructorCode: string;
      items: Array<{ name: string; quantity: number }>;
    }> = [];

    for (const id of uniqueIds) {
      const activeTraining = activeByInstructor.get(id);
      if (!activeTraining) continue;
      const levelTemplates =
        templatesByLevelId.get(activeTraining.trainingLevelId) ?? [];
      if (levelTemplates.length === 0) continue;
      const ins = instructorById.get(id);
      if (!ins) continue;
      instructorGroups.push({
        instructorId: id,
        name: ins.name,
        instructorCode: ins.instructorCode,
        items: levelTemplates.map((template) => ({
          name:
            (template as any).inventoryItem?.name ??
            `Item ${template.inventoryItemId}`,
          quantity: Math.max(1, Number(template.defaultQuantity ?? 1)),
        })),
      });
    }

    return {
      franchiseId,
      instructorIds: uniqueIds,
      lines,
      totalAmount: 0,
      instructorGroups,
    };
  }

  /**
   * Builds grouped student rows for unified invoice preview (no flat `lines`).
   * `orderedStudentIds` preserves request order; each group includes pricing + line items.
   */
  private _studentGroupsFromStudentPreview(
    preview: {
      students: Array<{
        studentId: number;
        studentName: string;
        levelId: number;
        levelName: string;
        levelCode: string;
        isFirstLevel: boolean;
        durationInMonths: number;
        royalty: number;
        royaltyGst: number;
        materialCost: number;
        materialCostGst: number;
        kitCost: number;
        kitCostGst: number;
        totalPrice: number;
      }>;
      lines: Array<{
        code: string;
        description: string;
        quantity: number;
        studentId?: number;
        inventoryItemId?: number;
        itemType?: "LEVEL" | "KIT" | "FEE";
      }>;
    },
    orderedStudentIds: number[],
  ): Array<{
    studentId: number;
    studentName: string;
    levelId: number;
    levelName: string;
    levelCode: string;
    isFirstLevel: boolean;
    durationInMonths: number;
    royalty: number;
    royaltyGst: number;
    materialCost: number;
    materialCostGst: number;
    kitCost: number;
    kitCostGst: number;
    totalPrice: number;
    items: Array<{
      name: string;
      quantity: number;
      inventoryItemId?: number;
      itemType: "LEVEL" | "KIT" | "FEE";
    }>;
  }> {
    const byBreakdown = new Map(preview.students.map((s) => [s.studentId, s]));
    const linesByStudent = new Map<number, typeof preview.lines>();
    for (const line of preview.lines) {
      if (line.studentId == null) continue;
      const bucket = linesByStudent.get(line.studentId) ?? [];
      bucket.push(line);
      linesByStudent.set(line.studentId, bucket);
    }
    return orderedStudentIds.map((id) => {
      const bd = byBreakdown.get(id);
      if (!bd) {
        throw new ErrorException(
          "STUDENT_NOT_FOUND",
          `Student ${id} missing from preview`,
        );
      }
      const items = (linesByStudent.get(id) ?? []).map((line) => {
        const idx = line.description.indexOf(" - ");
        const name =
          idx !== -1 ? line.description.slice(idx + 3) : line.description;
        return {
          name,
          quantity: line.quantity,
          inventoryItemId: line.inventoryItemId,
          itemType: (line.itemType ?? "FEE") as "LEVEL" | "KIT" | "FEE",
        };
      });
      return {
        studentId: bd.studentId,
        studentName: bd.studentName,
        levelId: bd.levelId,
        levelName: bd.levelName,
        levelCode: bd.levelCode,
        isFirstLevel: bd.isFirstLevel,
        durationInMonths: bd.durationInMonths,
        royalty: bd.royalty,
        royaltyGst: bd.royaltyGst,
        materialCost: bd.materialCost,
        materialCostGst: bd.materialCostGst,
        kitCost: bd.kitCost,
        kitCostGst: bd.kitCostGst,
        totalPrice: bd.totalPrice,
        items,
      };
    });
  }

  private async _previewStartingKits(
    items: Array<{
      streamId: number;
      tshirtItemId: number | null;
      quantity: number;
    }>,
    franchiseId: string,
  ) {
    const uniqueStreamIds = [...new Set(items.map((i) => i.streamId))];
    const streams = await this.streams.findByIds(uniqueStreamIds);
    if (streams.length !== uniqueStreamIds.length) {
      throw new ErrorException("NOT_FOUND", "One or more streams not found");
    }

    // Group rows by streamId — multiple rows per stream accumulate qty + tshirtBreakdown.
    const rowsByStreamId = new Map<
      number,
      Array<{ tshirtItemId: number | null; quantity: number }>
    >();
    for (const row of items) {
      const bucket = rowsByStreamId.get(row.streamId) ?? [];
      bucket.push({
        tshirtItemId: row.tshirtItemId ?? null,
        quantity: row.quantity,
      });
      rowsByStreamId.set(row.streamId, bucket);
    }

    // Batched t-shirt name lookup — one repo call for all unique non-null ids.
    const uniqueTshirtIds = [
      ...new Set(
        items
          .map((i) => i.tshirtItemId)
          .filter((id): id is number => id != null),
      ),
    ];
    const tshirtRows = uniqueTshirtIds.length
      ? await this.inventoryItems.findByIds(uniqueTshirtIds)
      : [];
    const tshirtNameById = new Map<number, string>(
      tshirtRows.map((r) => [r.id, r.name]),
    );

    const firstLevels = await Promise.all(
      streams.map((s) =>
        this.levels
          .findByStreamProgramDisplayOrder(s.id, s.programId!, 1)
          .then((lv) => {
            if (!lv) {
              throw new ErrorException(
                "BAD_REQUEST",
                `Stream ${s.id} has no first level configured`,
              );
            }
            return lv;
          }),
      ),
    );
    const firstLevelIds = firstLevels.map((lv) => lv.id);

    const programIds = [...new Set(firstLevels.map((lv) => lv.programId))];
    const termsByProgramId = new Map<number, any>();
    await Promise.all(
      programIds.map(async (programId) => {
        const terms =
          await this.franchiseNetwork.getInvoiceTermsForFranchiseProgram(
            franchiseId,
            programId,
          );
        if (!terms) {
          throw new ErrorException(
            "BAD_REQUEST",
            `No signed agreement terms for program ${programId}`,
          );
        }
        termsByProgramId.set(programId, terms);
      }),
    );

    const levelTemplates =
      await this.levelTemplates.findByLevelIdsWithItem(firstLevelIds);
    const templatesByLevelId = new Map<number, any[]>();
    for (const t of levelTemplates) {
      const bucket = templatesByLevelId.get(t.levelId) ?? [];
      bucket.push(t);
      templatesByLevelId.set(t.levelId, bucket);
    }

    const agreementIdByProgramId = new Map<number, number | null>(
      [...termsByProgramId.entries()].map(([pid, t]) => [pid, t.id ?? null]),
    );
    const selectedKitsByProgramId = await this.getSelectedProgramKits(
      franchiseId,
      programIds,
      agreementIdByProgramId,
    );

    let totalAmount = 0;

    const startingKitGroups: Array<{
      streamId: number;
      streamName: string;
      quantity: number;
      kitUnit: number;
      kitGstUnit: number;
      royaltyUnit: number;
      royaltyGstUnit: number;
      items: Array<{ name: string; quantity: number }>;
      tshirtBreakdown: Array<{
        tshirtItemId: number | null;
        tshirtName: string | null;
        quantity: number;
      }>;
    }> = [];

    const roundPaiseKit = (n: number) => Math.round(n * 100) / 100;

    for (const stream of streams) {
      const firstLevel = firstLevels.find((lv) => lv.streamId === stream.id)!;
      const rows = rowsByStreamId.get(stream.id) ?? [];
      const totalQty = rows.reduce((sum, r) => sum + r.quantity, 0);
      const terms = termsByProgramId.get(firstLevel.programId)!;

      const durationInMonths = Math.max(
        1,
        Number(firstLevel.durationInMonths ?? 1),
      );

      // Royalty: gstRoyalty=false → 18% surcharge; gstRoyalty=true → already inclusive.
      const royaltyNet = Number(terms.royalty ?? 0) * durationInMonths;
      const royaltyGstUnit =
        terms.gstRoyalty === false ? roundPaiseKit(royaltyNet * GST_RATE) : 0;
      const royalty = roundPaiseKit(royaltyNet + royaltyGstUnit);

      // Kit cost: NEVER attracts GST per business rule. (Bug fix: prior code
      // multiplied kitCost by 1.18 when `terms.gstMaterialCost === false`,
      // applying GST to a category that should not have it.)
      const kitGstUnit = 0;
      const kitCost = roundPaiseKit(Number(terms.kitCost ?? 0));

      const unitPrice = royalty + kitCost;
      const lineTotal = unitPrice * totalQty;
      totalAmount += lineTotal;

      const levelTemplatesForGroup =
        templatesByLevelId.get(firstLevel.id) ?? [];
      const kitRowsForGroup =
        selectedKitsByProgramId.get(firstLevel.programId) ?? [];
      startingKitGroups.push({
        streamId: stream.id,
        streamName: stream.name,
        quantity: totalQty,
        kitUnit: kitCost,
        kitGstUnit,
        royaltyUnit: royalty,
        royaltyGstUnit,
        items: [
          ...levelTemplatesForGroup.map((t) => ({
            name: (t as any).inventoryItem?.name ?? `Item ${t.inventoryItemId}`,
            quantity: Math.max(1, Number(t.defaultQuantity ?? 1)) * totalQty,
          })),
          // T-shirts are chosen via the dropdown and surfaced in
          // `tshirtBreakdown`; exclude them from the general kit items so they
          // are not double-counted in the invoice.
          ...kitRowsForGroup
            .filter((k) => k.category !== InventoryCategory.TShirts)
            .map((k) => ({
              name: k.name,
              quantity: Math.max(1, Number(k.quantity ?? 1)) * totalQty,
            })),
        ],
        tshirtBreakdown: rows.map((r) => ({
          tshirtItemId: r.tshirtItemId,
          // null name means "no t-shirt selected" ONLY when tshirtItemId is also null;
          // if an id is set but the lookup missed (e.g. soft-deleted), surface a sentinel
          // so callers can distinguish the two cases.
          tshirtName:
            r.tshirtItemId == null
              ? null
              : (tshirtNameById.get(r.tshirtItemId) ?? "Unknown t-shirt"),
          quantity: r.quantity,
        })),
      });
    }

    return { totalAmount, startingKitGroups };
  }

  async previewUnified(
    dto: {
      studentIds?: number[];
      instructorIds?: number[];
      startingKitItems?: Array<{
        streamId: number;
        tshirtItemId: number | null;
        quantity: number;
      }>;
      customItems?: Array<{
        studentId: number;
        inventoryItemId: number;
        quantity: number;
      }>;
      franchiseKitItems?: Array<{
        inventoryItemId: number;
        quantity: number;
      }>;
      franchiseKitProgramId?: number;
    },
    franchiseId: string,
  ) {
    const hasStudents = (dto.studentIds?.length ?? 0) > 0;
    const hasCIs = (dto.instructorIds?.length ?? 0) > 0;
    const hasKits = (dto.startingKitItems?.length ?? 0) > 0;
    const hasCustom = (dto.customItems?.length ?? 0) > 0;
    const hasFranchiseKit = (dto.franchiseKitItems?.length ?? 0) > 0;

    if (!hasStudents && !hasCIs && !hasKits && !hasCustom && !hasFranchiseKit) {
      throw new ErrorException(
        "BAD_REQUEST",
        "At least one of studentIds, instructorIds, startingKitItems, customItems, or franchiseKitItems is required",
      );
    }

    /**
     * Unified preview is group-first: `lines` is always empty.
     * Use `studentGroups`, `startingKitGroups`, and `instructorGroups` for UI and tooling.
     */
    let totalAmount = 0;

    let studentGroups: Array<{
      studentId: number;
      studentName: string;
      levelId: number;
      levelName: string;
      levelCode: string;
      isFirstLevel: boolean;
      durationInMonths: number;
      royalty: number;
      royaltyGst: number;
      materialCost: number;
      materialCostGst: number;
      kitCost: number;
      kitCostGst: number;
      totalPrice: number;
      items: Array<{
        name: string;
        quantity: number;
        inventoryItemId?: number;
        itemType: "LEVEL" | "KIT" | "FEE";
      }>;
    }> = [];

    let instructorGroups: Array<{
      instructorId: number;
      name: string;
      instructorCode: string;
      items: Array<{ name: string; quantity: number }>;
    }> = [];
    let startingKitGroups: Array<{
      streamId: number;
      streamName: string;
      quantity: number;
      kitUnit: number;
      kitGstUnit: number;
      royaltyUnit: number;
      royaltyGstUnit: number;
      items: Array<{ name: string; quantity: number }>;
      tshirtBreakdown: Array<{
        tshirtItemId: number | null;
        tshirtName: string | null;
        quantity: number;
      }>;
    }> = [];

    let customGroups: Array<{
      studentId: number;
      studentName: string;
      levelId: number;
      items: Array<{
        inventoryItemId: number;
        name: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }>;
      totalPrice: number;
    }> = [];

    let franchiseKitGroups: Array<{
      inventoryItemId: number;
      name: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }> = [];

    if (hasStudents) {
      const studentPreview = await this.previewForStudents(
        dto.studentIds!,
        franchiseId,
      );
      studentGroups = this._studentGroupsFromStudentPreview(
        studentPreview,
        dto.studentIds!,
      );
      totalAmount += Number(studentPreview.totalAmount);
    }

    if (hasCIs) {
      const ciPreview = await this.previewForInstructors(
        dto.instructorIds!,
        franchiseId,
      );
      instructorGroups = ciPreview.instructorGroups;
      // CI is always free; totalAmount unchanged
    }

    if (hasKits) {
      const kitPreview = await this._previewStartingKits(
        dto.startingKitItems!,
        franchiseId,
      );
      totalAmount += Number(kitPreview.totalAmount);
      startingKitGroups = kitPreview.startingKitGroups;
    }

    if (hasCustom) {
      const customPreview = await this.previewCustomItems(
        dto.customItems!,
        franchiseId,
      );
      customGroups = customPreview.customGroups;
      // Custom items are priced off inventory unitPrice with no GST split,
      // so they add to the total but not to gstAmount below.
      totalAmount += Number(customPreview.totalAmount);
    }

    if (hasFranchiseKit) {
      if (dto.franchiseKitProgramId == null) {
        throw new ErrorException(
          "BAD_REQUEST",
          "franchiseKitProgramId is required when ordering franchise-kit items",
        );
      }
      const fkPreview = await this._previewFranchiseKit(
        dto.franchiseKitItems!,
        franchiseId,
        dto.franchiseKitProgramId,
      );
      franchiseKitGroups = fkPreview.franchiseKitGroups;
      // Franchise-kit items are GST-exempt: add to the total but not gstAmount.
      totalAmount += Number(fkPreview.totalAmount);
    }

    // Sum GST across all groups; subtotal = total − gst keeps the UI math exact.
    const roundPaiseTotal = (n: number) => Math.round(n * 100) / 100;
    const studentGst = studentGroups.reduce(
      (sum, g) =>
        sum +
        Number(g.royaltyGst) +
        Number(g.materialCostGst) +
        Number(g.kitCostGst),
      0,
    );
    const kitGst = startingKitGroups.reduce(
      (sum, g) =>
        sum +
        (Number(g.royaltyGstUnit) + Number(g.kitGstUnit)) * Number(g.quantity),
      0,
    );
    const gstAmount = roundPaiseTotal(studentGst + kitGst);
    // Round the total the same way as the two figures beside it. It is
    // accumulated by repeated `+=` above, so it carries binary-float dust
    // (…5600000000002) while the persisted payment is DECIMAL(10,2). The
    // create-order guard compares `payment.amount < totalAmount`, so unrounded
    // dust rejects a payment that is exactly correct — and that rejection code
    // is deterministic, so orphan recovery refunds the customer instead of
    // creating their order.
    const roundedTotal = roundPaiseTotal(totalAmount);
    const subtotalAmount = roundPaiseTotal(roundedTotal - gstAmount);
    const isGstInclusive = gstAmount === 0;

    return {
      franchiseId,
      lines: [],
      totalAmount: roundedTotal,
      subtotalAmount,
      gstAmount,
      isGstInclusive,
      studentGroups,
      startingKitGroups: startingKitGroups ?? [],
      instructorGroups: instructorGroups ?? [],
      customGroups: customGroups ?? [],
      franchiseKitGroups: franchiseKitGroups ?? [],
    };
  }

  async previewCustomOrder(
    dto: {
      studentIds: number[];
      customItems: Array<{
        studentId: number;
        inventoryItemId: number;
        quantity: number;
      }>;
    },
    franchiseId: string,
  ) {
    if (!dto.studentIds?.length) {
      throw new ErrorException("BAD_REQUEST", "studentIds required");
    }

    const uniqueStudentIds = [...new Set(dto.studentIds)];
    const students = await this.students.findByIds(uniqueStudentIds);

    if (students.length !== uniqueStudentIds.length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }
    if (students.some((s) => s.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Student not in franchise");
    }

    const studentIdSet = new Set(uniqueStudentIds);
    if (dto.customItems.some((item) => !studentIdSet.has(item.studentId))) {
      throw new ErrorException(
        "BAD_REQUEST",
        "customItems contain studentId not in studentIds",
      );
    }

    const levelIds = [...new Set(students.map((s) => s.levelId))];
    const programIds = [...new Set(students.map((s) => s.programId))];

    const [levelTemplates, programKits] = await Promise.all([
      this.levelTemplates.findByLevelIds(levelIds),
      this.programKits.findByProgramIdsActive(programIds),
    ]);

    const allowedInventoryItemIds = new Set([
      ...levelTemplates.map((t) => t.inventoryItemId),
      ...programKits.map((k) => k.inventoryItemId),
    ]);

    const invalidItems = dto.customItems.filter(
      (item) => !allowedInventoryItemIds.has(item.inventoryItemId),
    );
    if (invalidItems.length > 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Items not available for order: ${[...new Set(invalidItems.map((i) => i.inventoryItemId))].join(", ")}`,
      );
    }

    const inventoryItemIds = [
      ...new Set(dto.customItems.map((item) => item.inventoryItemId)),
    ];
    const inventoryItems =
      await this.inventoryItems.findActiveByIds(inventoryItemIds);
    const priceById = new Map(
      inventoryItems.map((item) => [item.id, Number(item.unitPrice ?? 0)]),
    );

    const lines = dto.customItems.map((item) => ({
      studentId: item.studentId,
      inventoryItemId: item.inventoryItemId,
      quantity: item.quantity,
      unitPrice: priceById.get(item.inventoryItemId) ?? 0,
      totalPrice: (priceById.get(item.inventoryItemId) ?? 0) * item.quantity,
    }));

    return {
      franchiseId,
      lines,
      totalAmount: lines.reduce((sum, line) => sum + line.totalPrice, 0),
    };
  }

  /**
   * Prices custom (re-order) inventory lines for the unified order. Each item
   * must belong to its student's level templates or the program kit set — the
   * same allowed set surfaced by `listAvailableItemsForStudents`. Items are
   * priced off the inventory `unitPrice` with no GST. Returns groups keyed by
   * student so the UI can render them in their own "Custom materials" view.
   */
  async previewCustomItems(
    customItems: Array<{
      studentId: number;
      inventoryItemId: number;
      quantity: number;
    }>,
    franchiseId: string,
  ): Promise<{
    customGroups: Array<{
      studentId: number;
      studentName: string;
      levelId: number;
      items: Array<{
        inventoryItemId: number;
        name: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }>;
      totalPrice: number;
    }>;
    totalAmount: number;
  }> {
    if (!customItems?.length) {
      return { customGroups: [], totalAmount: 0 };
    }

    const studentIds = [...new Set(customItems.map((i) => i.studentId))];
    const students = await this.students.findByIds(studentIds);

    if (students.length !== studentIds.length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }
    if (students.some((s) => s.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Student not in franchise");
    }

    const levelIds = [...new Set(students.map((s) => s.levelId))];
    const programIds = [...new Set(students.map((s) => s.programId))];

    const [levelTemplates, programKits] = await Promise.all([
      this.levelTemplates.findByLevelIds(levelIds),
      this.programKits.findByProgramIdsActive(programIds),
    ]);

    const levelItemIdsByLevelId = new Map<number, Set<number>>();
    for (const t of levelTemplates) {
      const set = levelItemIdsByLevelId.get(t.levelId) ?? new Set<number>();
      set.add(t.inventoryItemId);
      levelItemIdsByLevelId.set(t.levelId, set);
    }
    // Kit items are offered across all involved programs (matches
    // listAvailableItemsForStudents, where the kit set is global).
    const kitItemIds = new Set(programKits.map((k) => k.inventoryItemId));

    const studentById = new Map(students.map((s) => [s.id, s]));

    for (const item of customItems) {
      const student = studentById.get(item.studentId)!;
      const allowed =
        (levelItemIdsByLevelId.get(student.levelId)?.has(
          item.inventoryItemId,
        ) ??
          false) ||
        kitItemIds.has(item.inventoryItemId);
      if (!allowed) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Item ${item.inventoryItemId} is not available for student ${item.studentId}`,
        );
      }
    }

    const inventoryItemIds = [
      ...new Set(customItems.map((i) => i.inventoryItemId)),
    ];
    const inventoryItems =
      await this.inventoryItems.findActiveByIds(inventoryItemIds);
    const itemById = new Map(inventoryItems.map((i) => [i.id, i]));

    type Group = {
      studentId: number;
      studentName: string;
      levelId: number;
      items: Array<{
        inventoryItemId: number;
        name: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }>;
      totalPrice: number;
    };
    const groupsByStudent = new Map<number, Group>();
    let totalAmount = 0;

    for (const item of customItems) {
      const inv = itemById.get(item.inventoryItemId);
      if (!inv) {
        throw new ErrorException(
          "BAD_REQUEST",
          `Inventory item ${item.inventoryItemId} is not active`,
        );
      }
      const unitPrice = Number(inv.unitPrice ?? 0);
      const lineTotal = unitPrice * item.quantity;
      totalAmount += lineTotal;

      const student = studentById.get(item.studentId)!;
      let group = groupsByStudent.get(item.studentId);
      if (!group) {
        group = {
          studentId: student.id,
          studentName: student.name,
          levelId: student.levelId,
          items: [],
          totalPrice: 0,
        };
        groupsByStudent.set(item.studentId, group);
      }
      group.items.push({
        inventoryItemId: inv.id,
        name: inv.name,
        quantity: item.quantity,
        unitPrice,
        totalPrice: lineTotal,
      });
      group.totalPrice += lineTotal;
    }

    return { customGroups: [...groupsByStudent.values()], totalAmount };
  }

  /**
   * Prices franchise-kit re-order items for the unified order. Items must belong
   * to the franchise's configured kit for the given program; priced off the
   * kit's effective unit price (per-franchise override or catalog price) and
   * GST-exempt. Mirrors `CreateOrderService.previewFranchiseKitOrder`.
   */
  async _previewFranchiseKit(
    items: Array<{ inventoryItemId: number; quantity: number }>,
    franchiseId: string,
    programId: number,
  ): Promise<{
    franchiseKitGroups: Array<{
      inventoryItemId: number;
      name: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }>;
    totalAmount: number;
  }> {
    if (!items?.length) return { franchiseKitGroups: [], totalAmount: 0 };

    // Gate (pre-payment): the franchisee may re-order franchise-kit items only
    // after the admin has dispatched the first (free) kit. Enforced here so the
    // live preview AND the payment total are blocked before any Razorpay charge,
    // not just at order creation.
    const mainAgreement =
      await this.agreements.getMainAgreementForFranchise(franchiseId);
    if (!mainAgreement?.materialsDispatched) {
      throw new ErrorException(
        "FORBIDDEN",
        "Your franchise kit hasn't been dispatched yet. The admin dispatches the first franchise kit; you'll be able to order kit items here once that's done.",
      );
    }

    const uniqueIds = [...new Set(items.map((i) => i.inventoryItemId))];
    if (uniqueIds.length !== items.length) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Duplicate inventoryItemId entries are not allowed in franchise kit items",
      );
    }

    const kitLines = await this.franchiseKit.getFranchiseKitLines(
      franchiseId,
      programId,
    );
    const priceByInventoryItemId = new Map(
      kitLines.map((line) => [line.inventoryItemId, line.effectiveUnitPrice]),
    );

    const invalid = items.filter(
      (i) => !priceByInventoryItemId.has(i.inventoryItemId),
    );
    if (invalid.length > 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        `Items not in this franchise's kit: ${invalid
          .map((i) => i.inventoryItemId)
          .join(", ")}`,
      );
    }

    const inventoryItems = await this.inventoryItems.findActiveByIds(uniqueIds);
    const nameById = new Map(inventoryItems.map((i) => [i.id, i.name]));

    const roundPaise = (n: number) => Math.round(n * 100) / 100;
    let totalAmount = 0;
    const franchiseKitGroups = items.map((item) => {
      const unitPrice = priceByInventoryItemId.get(item.inventoryItemId)!;
      const totalPrice = roundPaise(unitPrice * item.quantity);
      totalAmount += totalPrice;
      return {
        inventoryItemId: item.inventoryItemId,
        name: nameById.get(item.inventoryItemId) ?? "",
        quantity: item.quantity,
        unitPrice,
        totalPrice,
      };
    });

    return { franchiseKitGroups, totalAmount: roundPaise(totalAmount) };
  }
}
