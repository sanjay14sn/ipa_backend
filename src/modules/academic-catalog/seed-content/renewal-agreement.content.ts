import type { AgreementContent } from "@shared/types/agreement-content";

/**
 * RENEWAL Area Franchisee Agreement — structured, faithful transcription of
 * "ABACUS FRANCHISEE RENEWAL AGREEMENT.docx" (Ideal Play Abacus India Pvt Ltd).
 *
 * Transcribed VERBATIM. Only extraction artifacts were repaired (collapsing
 * runs of whitespace left by the DOCX paragraph extraction into single
 * spaces). Wording, clause numbering and order are unchanged. The numbered
 * clause headings in the DOCX are unnumbered in the source; they follow the
 * identical 1..29 clause sequence as the INITIAL agreement and are titled
 * accordingly here.
 *
 * Dynamic `{token}` placeholders used in this file (each on a point marked
 * `dynamic: true`, except the franchisor constants which are still tokens):
 *   {franchisorName}        — Franchisor company name (constant)
 *   {franchisorAddress}     — Franchisor corporate office address (constant)
 *   {franchiseeName}        — Franchisee's name
 *   {franchiseeAddress}     — Franchisee's residential/postal address
 *   {centreName}            — Franchise Centre name
 *   {centreAddress}         — Franchise Centre address
 *   {effectiveDate}         — "Signed on" / effective date
 *   {validTill}             — "Valid Till" date
 *   {tenureYears}           — Tenure of agreement, in years (the "period of 3 years" term)
 *   {renewalFee}            — Initial non-refundable Franchisee Renewal fee amount (no ₹)
 *   {gstClause}             — GST wording attached to the renewal fee, e.g. "( 18% GST)"
 *   {targetRoyalty}         — Total Royalty target payable during the Term
 *   {registrationCharges}   — Per-student registration fee (with GST breakdown wording)
 *   {materialCostPerLevel}  — Per-child Material Cost paid to Franchisor (level 2 onwards)
 *   {royaltyPerChild}       — Per-child-per-month royalty paid to Franchisor
 *   {bankAccountNo}         — Franchisor bank A/C number for royalty payments
 *   {franchiseeShareFourMonth}   — Apportionment: Franchisee share for four-month level
 *   {franchiseeShareThreeMonth}  — Apportionment: Franchisee share for three-month level
 *   {instructorShareFourMonth}   — Apportionment: Instructor share for four-month level
 *   {instructorShareThreeMonth}  — Apportionment: Instructor share for three-month level
 *   {franchisorAdminFourMonth}   — Apportionment: Franchisor administrative fee for four-month level (with GST)
 *   {franchisorAdminThreeMonth}  — Apportionment: Franchisor administrative fee for three-month level (with GST)
 *   {quarterlySalesQuota}        — Quarterly Sales Quota target
 *   {priorAgreementDate}    — Date of the prior Area Franchisee Agreement
 *   {priorAgreementExpiry}  — Date the prior Agreement came to an end
 *   {priorCentre}           — Centre/areas concerned by the prior Agreement
 */
export const renewalAgreementContent: AgreementContent = {
  title: "AREA FRANCHISEE AGREEMENT (RENEWAL)",
  description:
    "IDEAL PLAY ABACUS INDIA PVT LTD. (ISO 9001:2015 Certified Company) — Between {franchisorName} And {franchiseeName} — Signed on {effectiveDate}, Valid Till {validTill}, Centre at {centreName}.",
  sections: [
    {
      id: "recitals",
      title: "Parties & Recitals",
      description: "FRANCHISEE AGREEMENT",
      order: 0,
      points: [
        {
          id: "recitals-preamble",
          text: "THIS AGREEMENT MADE AND EXECUTED ON this the {effectiveDate} (‘Effective Date’) at Chennai.",
          dynamic: true,
        },
        {
          id: "recitals-by-and-between",
          text: "BY AND BETWEEN",
        },
        {
          id: "recitals-first-part",
          text: "Ideal Play Abacus India Pvt. Ltd, a company incorporated under the companies Act: 1956 and having its Corporate office Old no.20 New No. 14, Thiru Vi Ka, 3rd Street, Royapettah High Road, Opp to Keasari School, Mylapore, Chennai – 600 004. represented by its Managing Director Shaarada K Sriram, hereinafter referred to as the ‘FRANCHISOR’, which expression wherever the context permits unless repugnant, include its (successors in-office, representatives and assigns) of the FIRST PART",
        },
        {
          id: "recitals-and",
          text: "AND",
        },
        {
          id: "recitals-franchisee",
          text: "{franchiseeName} Residing at {franchiseeAddress} hereinafter referred to as ‘FRANCHISEE’ which expression wherever the context permits unless repugnant, include her/his (heirs, legal representatives, executors, administrators, successors and assigns) of the SECOND PART.",
          dynamic: true,
        },
        {
          id: "recitals-whereas-1",
          text: "WHEREAS the ‘Franchisor’ has exclusive rights over the technical know-how and concepts developed by them in teaching Mental Arithmetic to children in entire territory of India and to their products including the literature developed by them. The ‘Franchisor’ has a complete set of teaching system (hereinafter collectively referred to as (“the System and Product”) for purpose of teaching students a technique to carry out Mental Arithmetic.",
        },
        {
          id: "recitals-whereas-2",
          text: "WHEREAS the ‘Franchisee’ is desirous to acquire the right to use the System and Product and, to receive training and assistance for the technical know-how from the ‘Franchisor’ for the purpose of teaching students Mental Arithmetic at the ‘Franchise Centre’ under the ‘Name and Mark’ of the ‘Franchisor’.",
        },
        {
          id: "recitals-whereas-3",
          text: "WHEREAS the ‘Franchisor’ has agreed to appoint the party of the SECOND PART as the ‘Franchisee’ and has agreed to grant unto the ‘Franchisee’ the permission to use the ‘System and Product’ and, to impart training and provide assistance for the technical know-how to teach the students Mental Arithmetic under the ‘Name and Mark’ of the ‘Franchisor’ at the ‘Franchise Centre’.",
        },
        {
          id: "recitals-whereas-4",
          text: "WHEREAS the ‘Franchisee’ has the requisite infrastructure to teach the students Mental Arithmetic under the ‘Name and Mark’ of the ‘Franchisor’.",
        },
        {
          id: "recitals-whereas-5",
          text: "WHEREAS the ‘Franchisee’ acknowledges the fact that the ‘Franchisor’s acceptance of this Agreement does not constitute a representation, promise, warranty or guarantee by the ‘Franchisor’ that the Franchise Business will be profitable or otherwise successful",
        },
        {
          id: "recitals-whereas-6",
          text: "WHEREAS the ‘Franchisee’ acknowledges receiving and reading this Agreement and any addenda hereto and has been given an opportunity to clarify any provision that the ‘Franchisee’ did not understand. The ‘Franchisee’ further acknowledges that he understands and accepts the terms, conditions and covenants contained in this Agreement as being reasonably necessary to maintain ‘Franchisor’s’ high standards of quality and service and the uniformity of those standards and thereby to protect and preserve the goodwill of the ‘Name and Mark’ of the ‘Franchisor’. The parties have agreed to execute this Agreement to record the terms and conditions of their understanding thereto.",
        },
        {
          id: "recitals-whereas-prior-heading",
          text: "WHEREAS:-",
        },
        {
          id: "recitals-whereas-prior",
          text: "WHEREAS the franchisee under this agreement had entered into an Area Franchisee Agreement with the Franchisor by franchisee Agreement dated {priorAgreementDate} Concerning {priorCentre} areas and in pursuance thereoff the Franchisee had been carrying on the Franchisee under the Franchisor and the said franchisee Agreement had come to an end on {priorAgreementExpiry} and the Franchisor and the Franchisee had agreed mutually to renew the said franchisee Agreement on the following terms and conditions.",
          dynamic: true,
        },
        {
          id: "recitals-now-therefore",
          text: "NOW THEREFORE THIS AGREEMENT WITNESSES AND IN CONSIDERATION OF THE PREMISES, MUTUAL PROMISES, COVENANTS, WARRANTIES SET FORTH HEREINAFTER, IT IS MUTUALLY AGREED AND DECLARED BY AND BETWEEN THE PARTIES AS UNDER: -",
        },
      ],
    },
    {
      id: "clause-1-definitions",
      title: "1. DEFINITIONS",
      description:
        "In this Agreement, unless the context shall otherwise require, the following definitions shall apply: -",
      order: 1,
      points: [
        {
          id: "clause-1-agreement",
          text: "\"Agreement\" means this Franchise Agreement including all annexure and any subsequent written modifications hereto.",
        },
        {
          id: "clause-1-certificate",
          text: "“Certificate of Franchise Centre”: the certificate issued by FRANCHISOR to the Franchisee, granting the Franchisee the right to teach Mental Arithmetic at Centre and within the term stipulated thereon.",
        },
        {
          id: "clause-1-confidential-information",
          text: "“Confidential Information” Information, documentations, trade and other technical or business information, including proprietary materials, concepts, ideal, images, methods, teaching techniques (System), teaching aids (Products), financial conditions, marketing strategies, know-how, operations and intellectual property of the Franchisor, promotion techniques and knowledge of and experience in the operation and franchising of Franchise Business, disclosed directly or indirectly and in any form whatsoever (including, but not limited to, disclosure made in writing, oral or in the form of models, computer programmes, hard copy, soft copy or any human readable form, drawing or other instruments) furnished by the Franchisor to the Franchisee. Such Confidential Information shall also include but shall not be limited to written or oral information disclosed by the Franchisor and marked or stated as Confidential, at the time of disclosure.",
        },
        {
          id: "clause-1-course-details",
          text: "“Course Details” – The offered under the Franchisor’s System and Product are Regular, Elementary Level, Advanced Level and Grand Level, details of which are provided in the Manual annexed hitherto.",
        },
        {
          id: "clause-1-effective-date",
          text: "“Effective Date” shall be the date of the Franchisor’s execution of this Agreement.",
        },
        {
          id: "clause-1-franchise",
          text: "“Franchise” means non-exclusive, non-transferrable and non-assignable right to establish, run and operate the “Franchise Business” in the designated Territory.",
        },
        {
          id: "clause-1-franchise-business",
          text: "“Franchise Business” means the business of teaching Mental Arithmetic to the students using the System and Product of the Franchisor by the Franchisee as per the instructions of the Franchisor by using the technical know-how under the Name and Mark of the Franchisor, at the Franchise Centre.",
        },
        {
          id: "clause-1-franchise-centre",
          text: "“Franchise Centre”- The location at which the Franchisee would be conducting the course of the Franchisor",
        },
        {
          id: "clause-1-franchisee-fee",
          text: "“Franchisee Fee” The fee payable by the Franchisee to Franchisor pursuant to Clause 5 herein.",
        },
        {
          id: "clause-1-inspection-officer",
          text: "“Inspection Officer” A person who is authorized in writing by Franchisor to carry out such duties relating to inspection, supervision, regulation, control and maintenance of Franchisor standard and the System and Product at the Center.",
        },
        {
          id: "clause-1-instructor-permit",
          text: "“Instructor Permit” A permit issued by Franchisor to an Instructor, specifying the Franchisor programme, level and the validity period which the Instructor is authorized to teach at the Centre.",
        },
        {
          id: "clause-1-intellectual-property",
          text: "“Intellectual Property” shall include all Trademarks, service marks, trade names, Trademarks registrations, service mark registrations, copyrights, drawing, photographs, licenses, trade secrets and similar intangible property rights necessary for the conduct of the business of the Franchisor.",
        },
        {
          id: "clause-1-liability",
          text: "“Liability” shall mean and include the meaning ascribed to that term in Clause 18.",
        },
        {
          id: "clause-1-manual",
          text: "“Manual” shall include a comprehensive set of rules, regulations and instructions for the conduct of the Franchise by the Franchisee. The Manual shall form part of the Agreement and contents of the Manual shall be subject to revision from time to time.",
        },
        {
          id: "clause-1-month",
          text: "“Month” A calendar month according to the Gregorian calendar.",
        },
        {
          id: "clause-1-name-and-mark",
          text: "“Name and Mark” shall mean the tradename and trademark of the Franchisor which includes the trading name, mark, sign, logo under its intellectual property.",
        },
        {
          id: "clause-1-royalty",
          text: "“Royalty” The portion of fees of each student payable by the Franchisee to the Franchisor",
        },
        {
          id: "clause-1-student-fees",
          text: "“Student Fees” The Student Fees payable by students of the Centre which shall be fixed by Franchisor from time to time at its own discretion and of which there shall be 4 lessons (2 hours per lesson) per month.",
        },
        {
          id: "clause-1-system-and-product",
          text: "“System and Product” The teaching system (“the System”) and teaching aids (“the Products”) for Mental Arithmetic or otherwise formulated and created by Franchisor or as may be formulated and created by Franchisor or as may be formulated and created by Franchisor from time to time.",
        },
        {
          id: "clause-1-target",
          text: "“Target” The total Royalty Fees payable to the Franchisor by the Franchisee during the Term of this Agreement or such revised sum as may be imposed by Franchisor during the Renewed Term pursuant to Clause 5 herein.",
        },
        {
          id: "clause-1-term",
          text: "“Term” shall have the meaning set out in Clause4 (i) below.",
        },
        {
          id: "clause-1-termination",
          text: "“Termination” shall mean the termination of the Franchise Agreement by which the entire rights assigned to the Franchisee by the Franchisor as regards the Franchise stands revoked as set out in Clause 16.",
        },
      ],
    },
    {
      id: "clause-2-interpretation",
      title: "2. INTERPRETATION",
      order: 2,
      points: [
        {
          id: "clause-2-i",
          text: "Words and expressions importing the singular number shall include the plural number and vice versa.",
        },
        {
          id: "clause-2-ii",
          text: "Reference to the masculine gender will include reference to the feminine or neutral gender and vice versa.",
        },
        {
          id: "clause-2-iii",
          text: "The headings in this Franchise Agreement are inserted for convenience only and shall be ignored in interpreting the meaning of this Agreement.",
        },
        {
          id: "clause-2-iv",
          text: "Any reference to any statutory enactment shall be deemed to include a reference to such enactment as re-enacted, modified or amended.",
        },
        {
          id: "clause-2-v",
          text: "The use of the word “including” shall mean and be deemed to mean “including without limitation.",
        },
      ],
    },
    {
      id: "clause-3-ownership",
      title: "3. OWNERSHIP",
      order: 3,
      points: [
        {
          id: "clause-3-i",
          text: "Subject to the provisions herein contained, all rights in the System and Product are reserved by the Franchisor for its own use and benefit. Franchisee acknowledges that Franchisee shall not acquire any right, title, or interest in or to the System and Product as a result of the Franchisee’s use thereof. Franchisee acknowledges that Franchisor is the owner of the System and the Product and agrees that it will not challenge the validity of the System and the Product or the Franchisor ‘s ownership thereto.",
        },
      ],
    },
    {
      id: "clause-4-grant-and-renewal",
      title: "4. GRANT AND RENEWAL OF FRANCHISE",
      order: 4,
      points: [
        {
          id: "clause-4-i",
          text: "This Agreement shall, subject to the provision for termination in Clause 16 below, subsist for a period of {tenureYears} years with effect from {effectiveDate}",
          dynamic: true,
        },
        {
          id: "clause-4-ii",
          text: "The Franchisor hereby grants to the Franchisee, during the Term right and license to teach Mental Arithmetic using the System and Product for the Centre at {centreName} at {centreAddress}.",
          dynamic: true,
        },
        {
          id: "clause-4-iii-sublicense",
          text: "However, the Franchisee does not have the right to sub-license the System and Product in full or partially to any third party.",
        },
        {
          id: "clause-4-iv",
          text: "Subject to full compliance of the Franchisee’s obligations under this Agreement, the Franchisor agrees to teach the Franchisee to use the System and Product for the aforesaid purpose.",
        },
        {
          id: "clause-4-v",
          text: "The Franchisee may, if it desires a renewal of the Agreement, give a written notice of its intentions for renewal at least two months before the Expiry Date or such extended period as the Franchisor may agree to.",
        },
        {
          id: "clause-4-vi",
          text: "The Franchisor, on receipt of such notice of renewal, may, in its sole discretion, extend/renew the term of this Agreement at for such period not exceeding three (3) years, after the expiration of the term provided in this Agreement and upon payment of the Fees.",
        },
        {
          id: "clause-4-vii",
          text: "Renewal of the Franchise Agreement shall be effected by the execution by the Franchisor and the Franchisee of the Franchisor’s then-current form of franchise agreement (which may provide for higher fees and other significant provisions of which may vary, but without any further term or right of renewal), general releases and all other agreements and legal instruments and documents then customarily used by the Franchisor in the grant of franchises.",
        },
        {
          id: "clause-4-viii",
          text: "The parties agree that in the event of Franchisee closing down its business, such closure being attributable to a fault on his part, the Franchisor shall have the right to recover such amount towards the loss sustained by it from the Franchisee and have a lien on its assets for the same.",
        },
        {
          id: "clause-4-ix",
          text: "The parties confirm that each shall work independently within their sphere, subject however to all reasonable restrictions.",
        },
      ],
    },
    {
      id: "clause-5-franchise-centre",
      title: "5. FRANCHISE CENTRE",
      order: 5,
      points: [
        {
          id: "clause-5-i",
          text: "The Franchisee shall only conduct such Mental Arithmetic and Abacus classes at the Franchise Centre agreed under this Agreement.",
        },
        {
          id: "clause-5-ii",
          text: "The Franchisee submit application for any proposed change in the premises of the Franchise Centre to Franchisor at least two (2) months before the proposed change. The Franchisor is entitled to reject any change in premises to avoid any conflict of interest or competition among the Franchise Centres.",
        },
        {
          id: "clause-5-iii",
          text: "Upon the move of the Centre to the new premises, the Franchisee shall deliver the Certificate of Franchise Centre to Franchisor to enable the necessary amendment to be made.",
        },
        {
          id: "clause-5-iv",
          text: "The Franchisor may, if it considers appropriate, issue a new Certificate of Franchise Centre upon the move of the Centre to new premises and upon receipt of the prescribed fee.",
        },
        {
          id: "clause-5-v",
          text: "If the Franchisee intends to cease operation at the Centre, the Franchisee shall submit notice of intention to cease operation to Franchisor at least two (2) months before the cessation. The Franchisee shall also seek prior written consent of Franchisor on the proposed arrangements for the students at the Centre to continue with Franchisor programmes.",
        },
        {
          id: "clause-5-vi",
          text: "The Certificate of Franchise Centre shall be surrendered to Franchisor one (1) week before the cessation of operation and shall automatically cease to be valid upon the cessation of the operation at the Centre.",
        },
        {
          id: "clause-5-vii",
          text: "The Franchisee shall remove and return the Centre signboard to Franchisor within one (1) month after ceasing operation.",
        },
      ],
    },
    {
      id: "clause-6-franchise-fee-and-royalty",
      title: "6. FRANCHISE FEE AND ROYALTY",
      order: 6,
      points: [
        {
          id: "clause-6-i",
          text: "The Franchisee shall pay the initial non-refundable Franchisee Renewal fees of RS. {renewalFee}/-+( {gstClause}) to Franchisor on or before the date of this Agreement.",
          dynamic: true,
        },
        {
          id: "clause-6-ii",
          text: "The Franchisee agrees to pay the Franchisor a portion of the ‘Student Fees’ collected by the Franchisee at the Centre as ‘Royalty’ and the said ‘Student Fees’ collected shall be paid and apportioned among the Franchisor, Franchisee and the Instructor in the manner as provided in the Manual.",
        },
        {
          id: "clause-6-iii",
          text: "The royalty for each month shall be payable by the Franchisee on or before every seventh (7th) day of the next calendar month and all the payments can be payable by cheque / cash / bank in ( A/C. NO: {bankAccountNo}) or to any other A/C as indicated by the Franchisor",
          dynamic: true,
        },
        {
          id: "clause-6-iv",
          text: "Notwithstanding any provision to the contrary herein contained, the Franchisor shall be entitled to revise the amount of Student Fees, Royalty and any payments from time to time and shall be entitled to impose and collect from the Franchisee from time to time such other fees, dues or payment including but not limited to promotion and advertisement fees.",
        },
        {
          id: "clause-6-v",
          text: "The Franchisee shall endeavor to meet the target of RS.{targetRoyalty}/-(3YRS) being the total Royalty payable to the Franchisor during the Term thereof. Failing which, Franchisor shall have the right not to renew the Term hereof.",
          dynamic: true,
        },
      ],
    },
    {
      id: "clause-7-franchisor-rights-obligations",
      title: "7. FRANCHISOR’S RIGHTS AND OBLIGATIONS:",
      description: "The Franchisor hereby declares the following:",
      order: 7,
      points: [
        {
          id: "clause-7-i",
          text: "The Franchisor has the absolute right to promote the products and educational system of the Ideal Play Abacus System. The Franchisor shall to the best of its ability, promptly attend to all the necessary requirements of the Franchisee diligently.",
        },
        {
          id: "clause-7-ii",
          text: "All The course materials supplied to the Franchisee shall be free from defects and in case it is found that there are such defects, it will take all expeditious steps to rectify the same to the fullest satisfaction of the Franchisee.",
        },
        {
          id: "clause-7-iii",
          text: "Subject to the Franchisee’s compliance of the terms of this Agreement, Franchisor undertakes and confirms the following:",
        },
        {
          id: "clause-7-iv",
          text: "The Franchisor shall be responsible for conducting the necessary examinations and supply all that is necessary to enable the Franchisee to complete the course within the stipulated time.",
        },
        {
          id: "clause-7-v",
          text: "The Franchisor shall be responsible for training and updating the Course Instructor from time to time.",
        },
        {
          id: "clause-7-vi",
          text: "The Franchisor shall support the Franchisee in its effort to increase the intake of students as well as to promote the teaching of Mental Arithmetic using the System and Product at the cost and expenses of the Franchisee.",
        },
        {
          id: "clause-7-vii",
          text: "The Franchisor shall furnish examination papers to the Franchisee as and when necessary.",
        },
        {
          id: "clause-7-viii",
          text: "The Franchisor shall issue Certificate of Completion to students who have successfully completed each level of learning of Mental Arithmetic.",
        },
      ],
    },
    {
      id: "clause-8-franchisee-duties-obligations",
      title: "8. DUTIES AND OBLIGATIONS OF THE FRANCHISEE:",
      description: "The Franchisee shall:",
      order: 8,
      points: [
        {
          id: "clause-8-i",
          text: "To the best of its ability at all times observe, perform and comply with the rules and regulations given by the Franchisor.",
        },
        {
          id: "clause-8-ii",
          text: "Act loyally and faithfully to the Franchisor and obey all orders and instructions given by the Franchisor and act in utmost good faith in order to protect the interest of the Franchisor.",
        },
        {
          id: "clause-8-iii",
          text: "Shall conduct the Franchise Centre as per the standard information manual shared in the Schedule of this Agreement.",
        },
        {
          id: "clause-8-iv",
          text: "Shall purchase the materials supplied by the Franchisor and pay promptly the prices for the same as set out in Manual or at such prices as may be determined by the Franchisor considering the market fluctuation.",
        },
        {
          id: "clause-8-v",
          text: "Not conduct any similar type of mental arithmetic courses at the Franchise Centre or anywhere else and within the territory without the express permission of the Franchisor in writing.",
        },
        {
          id: "clause-8-vi",
          text: "At all times work diligently to increase the intake of students and sales of Product for the purpose of teaching Mental Arithmetic by adopting the System and Product and to protect and promote the interest of Franchisor",
        },
        {
          id: "clause-8-vii",
          text: "To conduct its business and uses its best endeavors to preserve and promote teaching of Mental Arithmetic using the System and Product and to enhance the reputation of Franchisor.",
        },
        {
          id: "clause-8-viii",
          text: "To offer full range of the Product for sales during promotional events which shall be implemented/offered by Franchisor from time to time.",
        },
        {
          id: "clause-8-ix",
          text: "Declares to keep confidential all information including the concept and trade secrets of the Franchisor courses and educational materials at any time during the currency, expiration or termination of this agreement.",
        },
        {
          id: "clause-8-x",
          text: "Keep and maintain proper books and accounts and register of students attending the Franchisor courses.",
        },
        {
          id: "clause-8-xi",
          text: "At all reasonable times permit the Franchisor to inspect all records with or without prior written notice from the Franchisor.",
        },
        {
          id: "clause-8-xii",
          text: "Submit all such reports at such required intervals called for by the Franchisor.",
        },
        {
          id: "clause-8-xiii",
          text: "Not assign or transfer its rights under this agreement to any third party without the prior written approval of the Franchisor.",
        },
        {
          id: "clause-8-xiv",
          text: "Provide the Franchisor with copy of the rental agreement in case where the course center(s) is situated in rented premises.",
        },
        {
          id: "clause-8-xv",
          text: "At the Franchisee’s cost, to send their own appointed staff (which shall first be approved by Franchisor) as Franchisor may from time to time reasonably require to attend any training courses for that purpose approved or arranged by Franchisor",
        },
        {
          id: "clause-8-xvi",
          text: "The Franchisee shall bear all cost and expenses for the setting up, operation and maintenance of the Centre including employment of staff for the purpose of teaching Mental Arithmetic using the System and Product.",
        },
        {
          id: "clause-8-xvii",
          text: "The Franchisee shall collect the Product from the Franchisor and the cost of delivery and postage of the Product by Franchisor shall be borne by the Franchisee.",
        },
        {
          id: "clause-8-xviii",
          text: "To strictly comply with and adhere to all the rules and regulations of Franchisor, including such rules and regulations as may be varied or revised by Franchisor from time to time.",
        },
      ],
    },
    {
      id: "clause-9-ownership-use-ip",
      title: "9. OWNERSHIP AND USE OF INTELLECTUAL PROPERTY",
      description: "The Franchisee undertakes the following:",
      order: 9,
      points: [
        {
          id: "clause-9-i",
          text: "Not use the Franchisor logo, trade mark emblem or design without the permission of the Franchisor in writing.",
        },
        {
          id: "clause-9-ii",
          text: "Understands that it is prohibited from photocopying, imitating or reproducing any of the Franchisor materials in any manner whatsoever.",
        },
        {
          id: "clause-9-iii",
          text: "The Intellectual Property particularly the System and Product shall be used by the Franchisee for the sole purpose of teaching Mental Arithmetic at the Centre. The Franchisee shall refrain from using or allowing the use of the Intellectual Property for any other private or commercial purpose.",
        },
        {
          id: "clause-9-iv",
          text: "Shall not reproduce or copy in any manner or way the Intellectual Property, whether indirectly or directly for the purpose of venturing into any other private or commercial purpose or for the purpose of setting up another teaching school, network other than the Centre herein, to teach Mental Arithmetic or any form of Mental Arithmetic.",
        },
        {
          id: "clause-9-v",
          text: "Shall notify the Franchisor of any suspected infringement of the Intellectual Property and shall take such reasonable action as the Franchisor may direct at the expense of the Franchisee in relation to such infringement.",
        },
        {
          id: "clause-9-vi",
          text: "To indemnify Franchisor for any liability incurred to third parties for any use of the Intellectual Property otherwise than in accordance with this Agreement.",
        },
        {
          id: "clause-9-vii",
          text: "On the expiry or termination of this Agreement forthwith to cease to use the Intellectual Property.",
        },
        {
          id: "clause-9-viii",
          text: "Not to carry any teaching of the Mental Arithmetic or trading of the System and Product which would or might reasonably be expected by the Franchisee to be detrimental to Franchisor ‘s interests.",
        },
        {
          id: "clause-9-ix",
          text: "Not to tamper with any markings or name plates or other indications of the source of origin of the Intellectual Property which may be placed by the Franchisor and not to alter the System and Product or remove, conceal or otherwise interfere with the brand name, Trade Name or Trade Mark.",
        },
        {
          id: "clause-9-x",
          text: "Not to use the Intellectual Property otherwise than as permitted by this Agreement",
        },
        {
          id: "clause-9-xi",
          text: "Not to use any name or mark similar to or capable of being confused with the Trade Name or Trade Mark",
        },
        {
          id: "clause-9-xii",
          text: "Not to use the Trade Name or the Trade Mark or any derivation of them in its trading or corporate name upon expiry or termination of this Agreement.",
        },
        {
          id: "clause-9-xiii",
          text: "To hold any additional goodwill generated by the Franchise for the Intellectual Property as bare trustee for Franchisor.",
        },
        {
          id: "clause-9-xiv",
          text: "Not teach Mental Arithmetic using the System and Product and at any other place other than to the students of the Centre. If the Franchisee intends to teach or promote the Mental Arithmetic using the System and Product other than the Centre he must obtain consent of Franchisor in writing.",
        },
      ],
    },
    {
      id: "clause-10-inspection",
      title: "10. INSPECTION",
      order: 10,
      points: [
        {
          id: "clause-10-i",
          text: "The Franchisee shall maintain proper recording and filing system and adhere to the standard set by Franchisor at all times.",
        },
        {
          id: "clause-10-ii",
          text: "The Inspection officer shall be entitled, from time to time, to supervise, regulate and control the standard of the Centre in accordance with the standard determined by Franchisor and to inspect all the Mental Arithmetic relevant registers, document, materials and articles. The Inspection Officer shall be entitled to remove and retain any book, register, document, material or other article, which appears to him to be detrimental to the interest of Franchisor or the students.",
        },
        {
          id: "clause-10-iii",
          text: "The Inspection Officer shall prepare a report on the Centre which has been inspected and furnish a copy of the report to the Franchisee. The Franchisee shall promptly carry out the recommendations and instructions contained in such report.",
        },
        {
          id: "clause-10-iv",
          text: "If the Franchisee fails to produce any Mental Arithmetic, all relevant register, document, material or article as required by the Inspection Officer or fails to carry out the recommendations and instructions contained in the Inspection Officer’s report, Franchisor shall be entitled to revoke the Certificate of Appointed Centre and the Franchisee shall have no claims against Franchisor.",
        },
      ],
    },
    {
      id: "clause-11-accounts-and-payment",
      title: "11. ACCOUNTS AND PAYMENT",
      order: 11,
      points: [
        {
          id: "clause-11-i",
          text: "The Franchisee shall keep proper and up to date books of account and records showing all transaction relating to business of the Centre and, in particular:",
        },
        {
          id: "clause-11-i-a",
          text: "the number of students registered at the Centre;",
        },
        {
          id: "clause-11-i-b",
          text: "Details of the students registered",
        },
        {
          id: "clause-11-ii",
          text: "Every student taking admission for the course to be conducted by the Franchisee under this Agreement shall first get himself/herself registered with the Franchisor by paying registration fee of {registrationCharges} GST may vary based on Prevailing Tax Rates by Indian Government or as may be fixed from time to time by the Franchisor. For the sake of convenience of the students, the registration fee shall be collected by the Franchisee on behalf of the Franchisor. The Franchisee shall immediately remit the amount of Registration Fee so collected to the Franchisor.",
          dynamic: true,
        },
        {
          id: "clause-11-iii",
          text: "the payment of fees received, receivable, payable or outstanding by the students and to make available to Franchisor on request such books of account, records, reports, returns and other information relating to the business of the Centre as Franchisor may reasonably require and to allow the authorized officers and employees of Franchisor to have access to any books and records of the kinds referred to herein.",
        },
        {
          id: "clause-11-iv",
          text: "At the end of each month the Franchisee shall submit to the Franchisor a monthly report furnishing the following information:",
        },
        {
          id: "clause-11-iv-a",
          text: "The names of students undergoing training",
        },
        {
          id: "clause-11-iv-b",
          text: "The names of students leaving the course",
        },
        {
          id: "clause-11-iv-c",
          text: "The progress of the training course",
        },
        {
          id: "clause-11-iv-d",
          text: "Names of the students appearing for exams and qualifying in the exams",
        },
        {
          id: "clause-11-v",
          text: "The Franchisor shall equip each student registered with it with a kit at the initial stage which shall contain an abacus, bag, T-shirt and books for the 1st level.",
        },
        {
          id: "clause-11-vi",
          text: "The Franchisee shall pay the Franchisor the initial fee as set out in Clause 6 (i) on signing these presents which does not bear any interest and non-refundable under any circumstances.",
        },
        {
          id: "clause-11-vii",
          text: "The Franchisee shall collect the particular portion fee as set out in Section 8 of the Schedule B and from that amount, pay a sum of {royaltyPerChild} per child per month to Franchisor. (GST may vary based on Prevailing Tax Rates by Indian Government.)",
          dynamic: true,
        },
        {
          id: "clause-11-viii",
          text: "The parties agree that all payments made, paid, received or receivable shall be the subject to the Tax Laws of India.",
        },
        {
          id: "clause-11-ix",
          text: "The parties agree that this agreement is on a principle to principle basis and does not constitute any agency, partnership or association between the parties.",
        },
        {
          id: "clause-11-x",
          text: "It is agreed that it shall be the responsibility of the Franchisor and Franchisee to comply with all laws, rules and regulations as far as the business of the parties is concerned.",
        },
        {
          id: "clause-11-xi",
          text: "The parties agree that the accounts and audit shall be maintained by a Chartered Accountant.",
        },
      ],
    },
    {
      id: "clause-12-non-compete",
      title: "12. NON-COMPETE",
      order: 12,
      points: [
        {
          id: "clause-12-i",
          text: "During the term of this Agreement, the Franchisee shall not, on its own or on behalf of or in connection with any third party, directly or indirectly, in any capacity whatsoever including as an employer, employee, principal, agent, joint-venture partner, partner, shareholder or other equity holder, independent contractor, licensor, licensee, franchiser, franchisee, Franchisee, consultant, supplier or trustee or by / through any corporation, cooperative, partnership, trust, unincorporated association or otherwise carry on, be engaged in, have any financial or other interest in or be otherwise commercially involved in any endeavour, activity or business which is similar to or is / may be in competition with the business of the Franchisor i.e., teaching of Mental Arithmetic or Abacus, pursuant to the terms and conditions of this Agreement. It is further agreed that the Franchisee shall not do any other business of a similar kind and nature nor shall he enter into any transaction with any other entity to market for the purposes of teaching Mental Arithmetic or Abacus.",
        },
      ],
    },
    {
      id: "clause-13-assignment-transfer-encumbrance",
      title: "13. ASSIGNMENT, TRANSFER AND ENCUMBRANCE",
      order: 13,
      points: [
        {
          id: "clause-13-i",
          text: "This Agreement, and any or all of the Franchisor’s rights and/or obligations under it, are transferable by the Franchisor in whole or in part, without the consent of the Franchisee and shall inure to the benefit of any person or entity to whom the Franchisor transfers it, or to any other legal successor to the Franchisor’s interests in this Agreement.",
        },
        {
          id: "clause-13-ii",
          text: "This Franchise Agreement is personal to the Franchisee and neither the Agreement nor any part or all of the ownership of the Franchisee may be voluntarily, involuntarily, directly or indirectly assigned, subdivided, sub-franchised or otherwise transferred by the Franchisee without the prior written consent of the Franchisor, and any such assignment or transfer without such consent shall constitute a breach hereof and shall convey no rights to or interest in the Agreement and shall be null and void.",
        },
        {
          id: "clause-13-iii",
          text: "The Franchisee shall not incur or purport to incur any liability on behalf of Franchisor or in any way pledge or purport to pledge Franchisor credit or accept any order to make contract binding upon Franchisor without the Franchisor first approving in writing.",
        },
      ],
    },
    {
      id: "clause-14-proprietary-confidential-info",
      title: "14. PROPRIETARY AND CONFIDENTIAL INFORMATION",
      description:
        "The Franchisee hereby covenants that they or their servants, agents shall acknowledge and agree that:",
      order: 14,
      points: [
        {
          id: "clause-14-i",
          text: "The Franchisor possesses certain confidential and proprietary information including but not limited to managerial techniques and other activities of the Business in which the Franchisor possesses valuable Confidential Information.",
        },
        {
          id: "clause-14-ii",
          text: "The Franchisor shall disclose such parts of the Confidential Information as are required for the operation of this Agreement to the Franchisee and in guidance to the Franchisee during the term of this Agreement.",
        },
        {
          id: "clause-14-iii",
          text: "The Franchisee will not acquire any interest in the Confidential Information, other than the right to utilize it in the development and operation of the Franchise Business during the term of the Agreement, and that the use or duplication of the Confidential Information in any other Franchise Business would constitute an unfair method of competition with the Franchisor and its other Franchisees.",
        },
        {
          id: "clause-14-iv",
          text: "The Franchisee will hold the Confidential Information absolutely secret and in strictest confidence and not to at any time during or after the Term, disclose or use or permit to be disclosed or used any of the Confidential Information or any other affairs of Franchisor for any purpose other than upon the instruction and direction of Franchisor.",
        },
        {
          id: "clause-14-v",
          text: "The Confidential Information is disclosed to the Franchisee solely on the condition that the Franchisee agrees, and the Franchisee does hereby agree, that it:",
        },
        {
          id: "clause-14-v-a",
          text: "Will use the Confidential Information only for the Business and not for any other purpose for all times to come ;",
        },
        {
          id: "clause-14-v-b",
          text: "Will maintain the absolute confidentiality of the Confidential Information during and after the term of this Agreement;",
        },
        {
          id: "clause-14-v-c",
          text: "Will not make unauthorized copies of any portion of the Confidential Information disclosed in any form; and",
        },
        {
          id: "clause-14-v-d",
          text: "Will adopt and implement all reasonable procedures prescribed from time to time by the Franchisor to prevent unauthorized use or disclosure of the Confidential Information.",
        },
        {
          id: "clause-14-vi",
          text: "Notwithstanding anything to the contrary contained in this Agreement, the restrictions on the Franchisee’s disclosure and use of the Confidential Information shall not apply to:",
        },
        {
          id: "clause-14-vi-a",
          text: "Information, processes or techniques which are or become generally known by operators of businesses that are competitive with Franchisees of the Franchisor, other than through disclosure (whether deliberate or inadvertent) by the Franchisee; or",
        },
        {
          id: "clause-14-vi-b",
          text: "Disclosure of Confidential Information in judicial, arbitral or administrative proceedings to the extent the Franchisee is legally compelled to disclose such information, provided the Franchisee shall have used its best efforts, and shall have afforded the Franchisor the opportunity, to obtain an appropriate protective order or other assurance satisfactory to the Franchisor of confidential treatment for the information required to be so disclosed.",
        },
        {
          id: "clause-14-vii",
          text: "All ideas, concepts, techniques or material relating to the operation of the Centre whether or not protectable intellectual property and whether created by or for the Franchisee or the Franchisee’s employees, must be promptly disclosed to the Franchisor and will be deemed to be the Franchisor’s sole and exclusive property and works made-for-hire for the Franchisor. To the extent any item does not qualify as a “work made-for-hire” for the Franchisor, by this paragraph the Franchisee assigns ownership of that item and all related rights to that item, to the Franchisor and agrees to sign whatever assignment or other documents the Franchisor requests to evidence the Franchisor’s ownership or to help the Franchisor obtain intellectual property rights in the item.",
        },
        {
          id: "clause-14-viii",
          text: "The Franchisee agrees that, as of the effective date of a Termination, the Franchisee shall immediately cease to use the Confidential Information disclosed to or otherwise learned or acquired and return to the Franchisor all copies of the Confidential Information loaned or made available to the Franchisee.",
        },
        {
          id: "clause-14-ix",
          text: "The parties understand that the information shared by the parties are highly secretive, confidential in nature and shall not disclose them either during the currency of the agreement or at any time thereafter.",
        },
      ],
    },
    {
      id: "clause-15-representations-warranties",
      title: "15. REPRESENTATIONS AND WARRANTIES",
      description: "The Parties represent and warrant as under:",
      order: 15,
      points: [
        {
          id: "clause-15-i",
          text: "They have the requisite power and authority to enter into this Agreement and perform all the obligations under this Agreement and that their obligations under this Agreement do not conflict with their obligations under any other Agreement or contract.",
        },
        {
          id: "clause-15-ii",
          text: "They have the requisite authority and approvals to perform their obligations under this Agreement. They shall, at all times, have the requisite statutory and other approvals to be in conformance with this Agreement and perform their obligations hereunder.",
        },
        {
          id: "clause-15-iii",
          text: "Each Party shall comply with all the terms and conditions of this Agreement and shall indemnify the other non-breaching Parties for any loss or damage caused to them for any breach of this Agreement by such Party.",
        },
        {
          id: "clause-15-iv",
          text: "The Franchisee shall not make any representation or give any warranty or guarantee whatever, whether express or implied in connection with the success of the System and Product in teaching students to produce Mental Arithmetic other than as contained in any advertising matter from time to time provided by Franchisor or in accordance with the Franchisor’s guarantee.",
        },
        {
          id: "clause-15-v",
          text: "In consideration of payment of amount specified in Clause 6 (i) by the Franchisee to the Franchisor and observation of the covenants on the part of the Franchisee contained in these presents, the Franchisor hereby agrees to license / grant to the Franchisee and the Franchisee hereby agree to accept the said license/ grant:",
        },
        {
          id: "clause-15-v-a",
          text: "to conduct Franchisor’s courses as set out in Section-3 of the Schedule hereto at the Franchisee’s area specified in Section-4 of the Schedule hereto; and",
        },
        {
          id: "clause-15-v-b",
          text: "to manage and operate the Centre for the duration specified in Section-5 of the Schedule hereto.",
        },
        {
          id: "clause-15-warrant-franchisee",
          text: "The Franchisee represents and warrants as under:",
        },
        {
          id: "clause-15-vi",
          text: "The Franchisee shall not make any additions or alterations to the Products, unless expressly permitted in writing by the Company.",
        },
        {
          id: "clause-15-vii",
          text: "The Franchisee shall use the intellectual property of the Company, the Know How and the Trademarks of the Company’s Licensor only for the purposes of this Agreement.",
        },
        {
          id: "clause-15-viii",
          text: "The Franchisee shall take and keep valid during the term of this Agreement, such insurance covers with respect to the Products as may be required by the Company.",
        },
      ],
    },
    {
      id: "clause-16-termination",
      title: "16. TERMINATION",
      order: 16,
      points: [
        {
          id: "clause-16-i",
          text: "The Franchisor may terminate the Agreement prior to the Expiry Date if the Franchisee:",
        },
        {
          id: "clause-16-i-a",
          text: "becomes bankrupt / goes into liquidation / becomes insolvent;",
        },
        {
          id: "clause-16-i-b",
          text: "if there is a change in the status / constitution / ownership / conversion into partnership firm or any other firm of change in the Franchised Business whether sole proprietor / partner / company;",
        },
        {
          id: "clause-16-i-c",
          text: "has an administrator or receiver of its undertaking appointed;",
        },
        {
          id: "clause-16-i-d",
          text: "commits an incurable breach of a material provision of the Agreement (see below);",
        },
        {
          id: "clause-16-i-e",
          text: "fails to remedy a breach complained of within a specified time;",
        },
        {
          id: "clause-16-i-f",
          text: "repeatedly breaches provisions of the Agreement;",
        },
        {
          id: "clause-16-i-g",
          text: "abandons the Franchised Business;",
        },
        {
          id: "clause-16-i-h",
          text: "is convicted of a [serious] criminal offence;",
        },
        {
          id: "clause-16-i-i",
          text: "persistent complaints to the Franchisor about the quality of service provided by the Franchisee;",
        },
        {
          id: "clause-16-i-j",
          text: "supplying misleading or false information in support of the franchise application;",
        },
        {
          id: "clause-16-i-k",
          text: "the Franchisee’s Franchised Business having a detrimental effect on the goodwill of the Franchised Business;",
        },
        {
          id: "clause-16-i-l",
          text: "failure to commence the Franchised Business within a specified period;",
        },
        {
          id: "clause-16-i-m",
          text: "failure to make payments due under the agreement;",
        },
        {
          id: "clause-16-i-n",
          text: "failure to operate the Franchised Business in accordance with the agreement in the manual [or the Franchisor’s reasonable instruction];",
        },
        {
          id: "clause-16-i-o",
          text: "the transfer of any rights, licenses, etc. other than in accordance with the terms of the Agreement;",
        },
        {
          id: "clause-16-i-p",
          text: "delay in submitting accounts and records;",
        },
        {
          id: "clause-16-i-q",
          text: "disclosure of confidential information;",
        },
        {
          id: "clause-16-i-r",
          text: "refusal to permit an inspection of Franchisee’s site or an examination or audit of any of the books, records, or financial statement;",
        },
        {
          id: "clause-16-i-s",
          text: "failure to obtain Franchisor’s approval where this is prescribed by the Agreement.",
        },
        {
          id: "clause-16-i-t",
          text: "Failure to conduct the Franchise Centre as per the standard information manual shared in the Schedule of this Agreement",
        },
        {
          id: "clause-16-i-u",
          text: "If the Franchise Centre if not functional for a period of 6 months consecutively, a notice is issued by the Franchisor and no response is received from the Franchisee",
        },
        {
          id: "clause-16-i-v",
          text: "If any modification or otherwise in law prohibits the activities envisaged under this Agreement.",
        },
        {
          id: "clause-16-i-w",
          text: "Uses the premise for activities other than the Franchise Business",
        },
      ],
    },
    {
      id: "clause-17-conditions-following-termination",
      title: "17. CONDITIONS FOLLOWING TERMINATION",
      description: "On termination of this Agreement, the Franchisee shall:",
      order: 17,
      points: [
        {
          id: "clause-17-a",
          text: "cease to trade under the Trade Name or Proprietary Marks",
        },
        {
          id: "clause-17-b",
          text: "not hold themselves out as the operators of the Franchised Business.",
        },
        {
          id: "clause-17-c",
          text: "not make or receive telephone calls in connection with the Franchised Business.",
        },
        {
          id: "clause-17-d",
          text: "pass enquiries, details of potential students to the Franchisor.",
        },
        {
          id: "clause-17-e",
          text: "not divulge or use any Confidential Information.",
        },
        {
          id: "clause-17-f",
          text: "fails to operate the business in accordance with the agreement [or the Franchisor’s reasonable instruction];",
        },
        {
          id: "clause-17-g",
          text: "give all the details of the students enrolled in all the courses under the Franchisee to the Franchisor.",
        },
        {
          id: "clause-17-h",
          text: "pay all monies owing to clients against unexecuted packages where applicable.",
        },
        {
          id: "clause-17-i",
          text: "return the System and Product to the Franchisor (without copying it).",
        },
        {
          id: "clause-17-j",
          text: "pay all debts owing to creditors of the Franchisee’s Franchised Business.",
        },
        {
          id: "clause-17-k",
          text: "Pay penalty of INR 2,00,000 to the Franchisor if the franchise agreement is terminated in any or all of the circumstances:",
        },
        {
          id: "clause-17-k-1",
          text: "Franchisee allowed course materials of Franchisor to be used at a center not being the Franchise Center",
        },
        {
          id: "clause-17-k-2",
          text: "Franchisee made unauthorized photocopies of the course materials",
        },
        {
          id: "clause-17-k-3",
          text: "Franchisee provided unauthoriesed training to course instructor / students without prior approval from the Franchisor",
        },
        {
          id: "clause-17-k-4",
          text: "Franchisee is found to be marketing of competitive programmes not authorized / conducted by the Franchisor.",
        },
        {
          id: "clause-17-l",
          text: "return all stationery of the Franchised Business to the Franchisor.",
        },
        {
          id: "clause-17-m",
          text: "join the Franchisor in cancelling any registered license agreement of the Trade Mark.",
        },
        {
          id: "clause-17-n",
          text: "the Franchisee shall not engage in any Franchised Business which competes with the Franchised Business in the Territory for period of [three] years after termination.",
        },
        {
          id: "clause-17-o",
          text: "The Franchisee shall not compete with the Franchised Business within the Territory of any other Franchisee for period of [three] years after the expiration and/or termination thereof.",
        },
        {
          id: "clause-17-p",
          text: "The Franchisee shall not for a period of [thirty six] months solicit any employees of the Franchisor or any individuals employed in the Franchisee’s Franchised Business in the last six months prior to termination.",
        },
        {
          id: "clause-17-q",
          text: "In the interest of continuity and protection of Franchised Business goodwill the Franchisor shall be entitled to enter directly themselves or through Franchisor’s approved agency on the Premises to operate the Franchisee’s Franchised Business free from encumbrances after termination or expiry upon efflux of time following written notice being given to the Franchisee. The Franchisor shall however pay to the Franchisee the following sums of money to compensate for the Franchisee’s capital invested in the Franchised Business:",
        },
        {
          id: "clause-17-q-1",
          text: "Infrastructure cost consisting of interiors, furniture, other utility materials supplied by the Franchisor and fixtures after taking into account depreciation @ 25% p.a. on straight line method.",
        },
        {
          id: "clause-17-q-2",
          text: "Equipments after taking into account depreciation @ 25% p.a. on straight line method.",
        },
        {
          id: "clause-17-r",
          text: "The Franchise, shall vacate the franchised premise within ten working days upon the termination of this Agreement.",
        },
        {
          id: "clause-17-s",
          text: "The Franchisee shall, in the event of Franchisor taking over the Franchised Business under clause mentioned above, take steps to transfer the ownership/tenancy rights in the Premises and the assets to the Franchisor together with any Lease or other agreements relating to the Franchised Business.",
        },
        {
          id: "clause-17-t",
          text: "Save and except as provided in this Agreement the Franchisee shall have no right and the Franchisor have no obligations to pay any compensation including damage or cost to the Franchisee on account of termination of the Agreement. The Franchisee shall meet all his obligations incurred or borne under the Agreement for undertaking the Franchisee operation including settling of dues (Statutory or otherwise), compensation etc. to the employees employed by the Franchisee.",
        },
        {
          id: "clause-17-u",
          text: "In the event that this Agreement is terminated/ expires in its entirety or with respect to any of the obligations hereunder, Franchisee shall forthwith return all the products, designs, pamphlets, artwork, hoarding and or any items/documents supplied by the Franchisor. The termination of this Agreement shall not discharge, affect or otherwise modify the right and obligations of the parties established or incurred prior to the termination hereof.",
        },
      ],
    },
    {
      id: "clause-18-liability",
      title: "18. LIABILITY:",
      order: 18,
      points: [
        {
          id: "clause-18-i",
          text: "As referred in Clause 25.1, there exists no fiduciary or principle and agent relationship between the Franchisor and the Franchisee.",
        },
        {
          id: "clause-18-ii",
          text: "The Franchisor shall not be liable for any act arsing out of the negligence or wilful omission of the Franchisor or his employees.",
        },
        {
          id: "clause-18-iii",
          text: "The Franchisor is hereby absolved from any liabilities that may arise in the due course of the Franchise Business.",
        },
        {
          id: "clause-18-iv",
          text: "The Franchisor is hereby absolved from all the liabilities that may arise between the Franchisee and any Third Party.",
        },
        {
          id: "clause-18-v",
          text: "The Franchisee shall be liable for all or any claims, damages and expenses of any nature whatsoever arising directly or indirectly or suffered by Franchisor by reason of any negligent, dishonest, criminal, IPR violations or fraudulent act of the Franchisee under this Agreement and/or for any loss and/or damage caused to Franchisor.",
        },
        {
          id: "clause-18-vi",
          text: "It is specifically agreed that Franchisee shall be solely and exclusively liable for the services provided by it to third parties including customers/clients and also for all the activities carried out by it to fulfil its obligations hereunder and/or for any loss and/or damage including loss of goodwill etc. caused to Franchisor due to the same.",
        },
        {
          id: "clause-18-vii",
          text: "If the Franchisee is in breach of any of terms, conditions, covenants and obligations under this Agreement or if there is any claim is made against the Franchisor in respect of the Franchisee’s employees and/or breach of this Agreement by the Franchisee, the Franchisee shall indemnify Franchisor against all loss, damages, costs and expenses awarded against or incurred by Franchisor in connection with the claim.",
        },
        {
          id: "clause-18-viii",
          text: "Notwithstanding Clause 25.1 herein, if the Franchisee breach any of the covenants under Clauses 9, 12 and 14 in this Agreement, the Franchisee shall be liable to pay Franchisor liquidated damages of Rs 2,00,000.00 without prejudice to Franchisor claim against the Franchisee for any other claim of damages in respect of any other breach other Clauses 9, 12 and 14 herein.",
        },
      ],
    },
    {
      id: "clause-19-non-retention-of-funds",
      title: "19. NON-RETENTION OF FUNDS",
      order: 19,
      points: [
        {
          id: "clause-19-i",
          text: "The Franchisee does not have the right to offset or withhold payments owed to the Franchisor for amounts purportedly due to the Franchisee from the Franchisor as a result of any dispute of any nature but will pay such amounts to the Franchisor and only thereafter seek reimbursement. If the Franchisee believes that the Franchisor has violated any legal duty to the Franchisee, the Franchisee will, notwithstanding such dispute, pay as designated all sums specified under this Agreement or any other agreement, to be paid to the Franchisor (including royalties, any unpaid portion of the initial franchise fee and any marketing contributions and/or amounts payable to Franchisee councils and/or cooperatives) and will not withhold any payments until and unless such dispute has been finally determined in the Franchisee’s favour.",
        },
      ],
    },
    {
      id: "clause-20-dispute-resolution",
      title: "20. DISPUTE RESOLUTION",
      order: 20,
      points: [
        {
          id: "clause-20-i",
          text: "The following provisions shall apply if any dispute or difference arises between the Parties relating to, connected with or out of this Agreement (the ‘Dispute’).",
        },
        {
          id: "clause-20-ii",
          text: "A Dispute will be deemed to arise when one Party serves on the other Party a notice stating the nature of the Dispute (a ‘Notice of Dispute’).",
        },
        {
          id: "clause-20-iii",
          text: "The Parties hereto agree that they will use all reasonable efforts to resolve between themselves, any Disputes arising out of or relating to this Agreement through negotiations.",
        },
        {
          id: "clause-20-iv",
          text: "Any dispute arising out of or in connection with this Agreement, except for controversies, disputes, or claims related to or based on the Franchisee’s use of the Name and Mark, the Franchisee’s obligation to make royalty or other payments to the Franchisor or the Franchisee’s post-termination obligations, which could not be settled by Parties through negotiations, the Parties agree to submit any dispute arising between them to arbitration.",
        },
        {
          id: "clause-20-v",
          text: "The Parties shall submit to Arbitration after the period of sixty (60) days from the service of the Notice of Dispute, shall be referred to and finally resolved by arbitration in accordance with the Arbitration and Conciliation Act, 1996 (‘Act’) and rules framed there under for the time being in force, and all proceedings shall be conducted in English at Chennai.",
        },
        {
          id: "clause-20-vi",
          text: "The disputing Parties shall mutually appoint a sole arbitrator. In the event the disputing Parties are unable to agree upon a single arbitrator within a period of 30 (thirty) days from the date of service of Notice of Dispute, the arbitrator shall be appointed by the High Court in accordance with the Act.",
        },
        {
          id: "clause-20-vii",
          text: "The Franchisee and Franchisor agree that Arbitration shall be conducted on an individual, not a class-wide, basis and that the Franchisor and the Franchisee shall be the only parties to any Arbitration proceeding and that no such arbitration proceeding may be consolidated with any other arbitration proceeding, nor shall any other person be joined as a party to such arbitration proceeding.",
        },
        {
          id: "clause-20-viii",
          text: "The decision of the Arbitrator in the form of an arbitral award shall be final and binding on the Parties. The judgment upon the award may be entered in any court of competent jurisdiction.",
        },
        {
          id: "clause-20-ix",
          text: "Except claims for royalty fees and advertising contributions and other amounts owed to the Franchisor, any and all claims arising out of or relating to this Agreement or the relationship of the Franchisee and the Franchisor in connection with the Franchisee’s operation of the Franchise Business shall be barred unless an action or proceeding is commenced within one (1) year from the date the Franchisee or the Franchisor knew or should have known of the facts giving rise to such claims.",
        },
        {
          id: "clause-20-x",
          text: "This Agreement shall be governed and interpreted in accordance with the laws of the Republic of India, and the Parties irrevocably submit to the exclusive jurisdiction of courts at Chennai.",
        },
        {
          id: "clause-20-xi",
          text: "This provision shall continue in full force and effect subsequent to and notwithstanding expiration or termination of this Agreement.",
        },
      ],
    },
    {
      id: "clause-21-jurisdiction",
      title: "21. JURISDICTION",
      order: 21,
      points: [
        {
          id: "clause-21-i",
          text: "The Franchisee agrees that any action arising out of or relating to this Agreement otherwise as a result of the relationship between the Franchisor and the Franchisee, which is not required to be arbitrated hereunder or as to which arbitration is waived, must be commenced in the Court of general jurisdiction of Chennai, and the Franchisee irrevocably submits to the jurisdiction of such courts and waives any objection to jurisdiction or venue of such court.",
        },
      ],
    },
    {
      id: "clause-22-waivers",
      title: "22. WAIVERS",
      order: 22,
      points: [
        {
          id: "clause-22-i",
          text: "The Franchisor’s waiver of any breaches under this Agreement (whether by failure to exercise a power or right available to the Franchisor, failure to insist on strict compliance with the terms, obligations or conditions of any agreement, development of a custom or practice between the Franchisee and the Franchisor, which is at variance with the terms of any Agreement, acceptance of partial or other payments or otherwise) with respect to the Franchisee, will not affect the Franchisor’s rights with regard to any breach by the Franchisee or constitute a waiver of the Franchisor’s right to demand exact compliance by the Franchisee with the terms of this Agreement.",
        },
        {
          id: "clause-22-ii",
          text: "Subsequent or other acceptance by the Franchisor of any payments or performance by the Franchisee will not be deemed a waiver of any preceding or other breach by the Franchisee of this Agreement. The rights and remedies provided in this Agreement are cumulative and the Franchisor will not be prohibited from exercising any rights or remedies provided under this Agreement or permitted under law or equity.",
        },
      ],
    },
    {
      id: "clause-23-entire-agreement",
      title: "23. ENTIRE AGREEMENT",
      order: 23,
      points: [
        {
          id: "clause-23-i",
          text: "This Agreement, including the introduction and Annexures hereto, constitutes the entire agreement between the Franchisor and the Franchisee and there are no other oral or written understandings or agreements between the Franchisor and Franchisee concerning the subject matter of this Agreement. Except as expressly provided otherwise in this Agreement, this Agreement may be modified only by written agreement signed by both the Franchisor and the Franchisee.",
        },
      ],
    },
    {
      id: "clause-24-severability",
      title: "24. SEVERABILITY, SUBSTITUTION OF VALID PROVISIONS",
      order: 24,
      points: [
        {
          id: "clause-24-i",
          text: "Except as otherwise stated in this Agreement, each provision of this Agreement, and any portion of any provision, is severable (including, but not limited to, any provision affecting any rights to recovery for breach of any legal obligation), and the remainder of this Agreement will continue in full force and effect.",
        },
        {
          id: "clause-24-ii",
          text: "To the extent that any provision restricting the Franchisee’s competitive activities is deemed unenforceable, the Franchisee and the Franchisor agree that such provisions will be enforced to the fullest extent permissible under governing law. The Franchisor may modify any invalid or unenforceable provision to the extent required to be valid and enforceable and the Franchisee shall be bound by such modified provisions.",
        },
        {
          id: "clause-24-iii",
          text: "The terminations of this Agreement (for whatever reason) shall not terminate any provision which is expressly or by implication provided to come into or continue in force after such termination and shall be without prejudice to the accrued rights and liabilities and other remedies of the parties of this Agreement.",
        },
      ],
    },
    {
      id: "clause-25-independent-contractors-indemnification",
      title: "25. INDEPENDENT CONTRACTORS AND INDEMNIFICATION",
      order: 25,
      points: [
        {
          id: "clause-25-i",
          text: "The Franchisor and the Franchisee are independent contractors. The Franchisor and the Franchisee agree that there does not exist any fiduciary relationship between them.",
        },
        {
          id: "clause-25-ii",
          text: "Neither the Franchisor nor the Franchisee shall make any agreements or representations in the name of or on behalf of the other or that their relationship is other than that of Franchisor-Franchisee and neither the Franchisor nor the Franchisee shall be obligated by or have any liability under any agreements or representations made by the other that are not expressly authorized hereunder.",
        },
        {
          id: "clause-25-iii",
          text: "The Franchisee agrees to indemnify the Franchisor and the Indemnified Parties from and against, and to reimburse any of the Indemnified Parties for, any and all claims, obligations, damages, costs and taxes arising directly or indirectly out of the Franchise Business the Franchisee conducts under this Agreement, or the Franchisee’s breach of this Agreement. This indemnification shall be fully applicable and shall not be voided or otherwise affected by any allegation or claims that the Franchisor has been negligent in any degree.",
        },
      ],
    },
    {
      id: "clause-26-notice",
      title: "26. NOTICE",
      order: 26,
      points: [
        {
          id: "clause-26-i",
          text: "Any notice to be given under, or in connection with the matters contemplated by, this Agreement shall be in writing and shall be deemed to have been received by the addressee: -",
        },
        {
          id: "clause-26-i-a",
          text: "within 72 hours of posting if it is sent by A.R. Registered post with postage prepaid to the addressee’s address herein mentioned;",
        },
        {
          id: "clause-26-i-b",
          text: "if it is dispatched by hand to the addressee’s address herein mentioned; or",
        },
        {
          id: "clause-26-i-c",
          text: "within 24 hours if it is sent by facsimile (with confirmation slip) or by electronic mail (with correct electronic mail number).",
        },
      ],
    },
    {
      id: "clause-27-binding-effect",
      title: "27. BINDING EFFECT",
      order: 27,
      points: [
        {
          id: "clause-27-i",
          text: "This Agreement shall be binding upon the respective assigns, heirs, personal representatives and successors in title of the parties hereto.",
        },
        {
          id: "clause-27-ii",
          text: "All regulations, circulars, instructions issued in writing by Franchisor at any time shall be binding on the Franchisee who shall duly comply with the same.",
        },
      ],
    },
    {
      id: "clause-28-language",
      title: "28. LANGUAGE",
      order: 28,
      points: [
        {
          id: "clause-28-i",
          text: "All notices given under this Agreement shall be in English and if there is any discrepancy between any document and any version of the same, the English version shall be definitive and authoritative one.",
        },
      ],
    },
    {
      id: "clause-29-force-majeure",
      title: "29. FORCE MAJEURE",
      order: 29,
      points: [
        {
          id: "clause-29-i",
          text: "Neither the Franchisor nor the Franchisee shall be liable for any loss or damage or deemed to be in breach of this Agreement if a failure to perform particular obligations results from System and Product shortages, inadequate supply or unavailability of teaching materials, labour, material, or energy, or the voluntary surrender of the right to acquire or use any of the foregoing in order to accommodate or comply with the orders, requests, regulations, recommendations, or instructions of any central, state or municipal government or any department or agency thereof;",
        },
        {
          id: "clause-29-ii",
          text: "Compliance with any law, ruling, order, regulation, requirement or instruction of any federal, state or municipal government or any department or agency thereof;",
        },
        {
          id: "clause-29-iii",
          text: "Acts of God;",
        },
        {
          id: "clause-29-iv",
          text: "Fire, strikes, embargos, war or riot; or",
        },
        {
          id: "clause-29-v",
          text: "Any other similar event or cause.",
        },
        {
          id: "clause-29-vi",
          text: "Any delay resulting from any of such causes shall extend the time for performance or excuse performance, in whole or in part, as may be reasonable, except that such causes shall not excuse payments of amounts owed at the time of such occurrence or payment of any amounts due thereafter.",
        },
        {
          id: "clause-29-agreement-in-duplicate-heading",
          text: "AGREEMENT IN DUPLICATE:",
        },
        {
          id: "clause-29-agreement-in-duplicate",
          text: "The Agreement is made and executed in two original copies, one each retained by the Franchisee and by the Franchisor",
        },
      ],
    },
    {
      id: "testimonium",
      title: "TESTIMONIUM",
      order: 30,
      points: [
        {
          id: "testimonium-witness",
          text: "IN WITNESS whereof the Parties hereto have hereunto set their respective hands on the day, month and the year hereinabove written.",
        },
        {
          id: "testimonium-signed",
          text: "Signed and delivered On behalf of the Franchisor — Signed and delivered on behalf of the Franchisee",
        },
        {
          id: "testimonium-franchisor-name",
          text: "Signature: Name: Ms. SHAARADA K SRIRAM (on behalf of {franchisorName})",
        },
        {
          id: "testimonium-franchisee-name",
          text: "Signature: Name: {franchiseeName} (Franchisee)",
          dynamic: true,
        },
        {
          id: "testimonium-witnesses",
          text: "In the presence of: - 1. Signature 2. Name: Ms. ANU 3. Address: {franchisorAddress}",
        },
        {
          id: "testimonium-franchisee-witness",
          text: "1. Signature 2. Name: 3. Address:",
        },
      ],
    },
    {
      id: "schedule",
      title: "SCHEDULE",
      description:
        "INFORMATION MANUAL FOR SETTING UP AND CONDUCTING OF FRANCHISE CENTRE (Which is to be taken, read and constructed as an integral and essential part of this Agreement)",
      order: 31,
      points: [
        {
          id: "schedule-course-details-heading",
          text: "COURSE DETAILS",
        },
        {
          id: "schedule-course-details-regular",
          text: "Regular: 2-6 Levels: 3 months per level",
        },
        {
          id: "schedule-course-details-elementary",
          text: "Elementary & Regular: 1st Level – 4 months; 2nd level onwards-3 months per level",
        },
        {
          id: "schedule-course-details-advanced",
          text: "Advanced Level: 4 levels of 3 months each",
        },
        {
          id: "schedule-course-details-grand",
          text: "Grand Level: 3 Levels of 3 months each",
        },
        {
          id: "schedule-material-fee-heading",
          text: "MATERIAL FEE TABLE",
        },
        {
          id: "schedule-material-fee-regular",
          text: "Regular: 2-6 Levels: 3 months per level",
        },
        {
          id: "schedule-material-fee-elementary",
          text: "Elementary & Regular: 1st Level – 4 months; 2nd level onwards-3 months per level",
        },
        {
          id: "schedule-material-fee-advanced",
          text: "Advanced Level: 4 levels of 3 months each",
        },
        {
          id: "schedule-material-fee-grand",
          text: "Grand Level: 3 Levels of 3 months each",
        },
        {
          id: "schedule-material-fee-revision-note",
          text: "The fee shall be subject to revision by the Franchisor from time to time.",
        },
        {
          id: "schedule-apportionment-heading",
          text: "APPORTIONMENT OF STUDENT FEE AS ROYALTY",
        },
        {
          id: "schedule-apportionment-intro-1",
          text: "A portion of the ‘Student Fees’ shall be collected by the Franchisee at the Centre as ‘Royalty’.",
        },
        {
          id: "schedule-apportionment-intro-2",
          text: "The said ‘Student Fees’ collected shall be paid and apportioned among the Franchisor, Franchisee and the Instructor in the following manner:",
        },
        {
          id: "schedule-apportionment-franchisee",
          text: "Rs.{franchiseeShareFourMonth}/-(FOR FOUR MONTHS) & Rs.{franchiseeShareThreeMonth}/-(FOR THREE MONTHS) per level shall be retained by the Franchisee;",
          dynamic: true,
        },
        {
          id: "schedule-apportionment-instructor",
          text: "Rs.{instructorShareFourMonth}/-(FOR FOUR MONTHS) & Rs.{instructorShareThreeMonth}/-(FOR THREE MONTHS) per level shall be the Instructor(s)’ entitlement; and",
          dynamic: true,
        },
        {
          id: "schedule-apportionment-franchisor-admin",
          text: "{franchisorAdminFourMonth} (FOR FOUR MONTHS) & {franchisorAdminThreeMonth} (FOR THREE MONTHS) per level shall be paid to Franchisor as administrative fees. (GST may vary based on Prevailing Tax Rates by Indian Government)",
          dynamic: true,
        },
        {
          id: "schedule-apportionment-material-cost",
          text: "{materialCostPerLevel} (FOR THREE MONTHS) 2nd level onwards per level shall be paid to Franchisor as a Material Cost.( GST may vary based on Prevailing Tax Rates by Indian Government)",
          dynamic: true,
        },
        {
          id: "schedule-performance-target-intro",
          text: "The Franchisee shall endeavor to meet a performance target for each level as follows:",
        },
        {
          id: "schedule-performance-target-quota",
          text: "The Franchisee shall endeavor to meet the Quarterly Sales Quota fixed at Rs.{quarterlySalesQuota}/-.",
          dynamic: true,
        },
        {
          id: "schedule-performance-target-revision",
          text: "The target and quarterly sales quota shall be revised from time to time by the Franchisor.",
        },
        {
          id: "schedule-certificate-heading",
          text: "CERTIFICATE OF FRANCHISE CENTRE AND STUDENT CERTIFICATE",
        },
        {
          id: "schedule-certificate-i",
          text: "The Certificate of Appointed Centre shall be displayed at an accessible and visible place at the Centre.",
        },
        {
          id: "schedule-certificate-ii",
          text: "If the Franchisee wishes to renew the Certificate of Franchise Centre, the Franchisee shall at least one (1) month prior to the expiry date of the Certificate of Appointed Centre apply to Franchisor for by submitting a duly completed renewal form and the prescribed application fee. Any renewal shall be at the sole and absolute discretion of Franchisor and on such terms as may be determined by Franchisor subject to the Franchisee’s compliance with the provisions in this Agreement.",
        },
        {
          id: "schedule-certificate-iii",
          text: "If a Certificate of Franchise Centre or student certificate is lost or defaced, the Franchisee shall forthwith report the loss or defacement to Franchisor and shall make an application for replacement of the Certificate of Appointed Centre or student certificate. If Franchisor is satisfied that such loss or defacement is unintentional, Franchisor shall replace the Certificate of Franchise Centre or student certificate by issuing a replacement certificate upon receipt of the prescribed fee.",
        },
        {
          id: "schedule-certificate-iv",
          text: "No variation, amendment, verification or replacement of a Certificate of Franchise Centre or student certificate shall be made except by Franchisor. The Franchisee shall upon the request by Franchisor deliver the Certificate of Franchise Centre or student certificate to Franchisor for purposes of variation, amendment, verification or replacement.",
        },
        {
          id: "schedule-examination-heading",
          text: "EXAMINATION:",
        },
        {
          id: "schedule-examination-i",
          text: "The question papers for the examinations shall be drawn by the Franchisor",
        },
        {
          id: "schedule-examination-ii",
          text: "It is agreed by and between the parties that the certificates to be issued to the students on successful completion of the course shall be issued by the Franchisor under the signature of the person authorized by them in this respect and that the Franchisee shall not issue any certificate to any student in any form whatsoever and for whatever purpose and at any level of training.",
        },
        {
          id: "schedule-training-heading",
          text: "TRAINING AND MAINTENANCE OF THE FRANCHISE: The Franchisee shall:",
        },
        {
          id: "schedule-training-i",
          text: "Not give training to any person without written authorization from Franchisor and also ensure that only qualified persons with valid Instructor’s Permit issued by the Franchisor be allowed to teach at the Centre.",
        },
        {
          id: "schedule-training-ii",
          text: "Not give training to anybody without written authorization from Franchisor to ensure that only qualified persons with valid Instructor Permit issued by Franchisor are allowed to teach at the Centre.",
        },
        {
          id: "schedule-training-iii",
          text: "Send the Instructors to attend refresher training programmed before the expiry of his/her Instructor Permit when called for by Franchisor",
        },
        {
          id: "schedule-training-iv",
          text: "Give full commitment and support and take part in all functions and events organized by Franchisor",
        },
        {
          id: "schedule-training-v",
          text: "Maintain the Centres to the satisfaction of Franchisor for displaying any System and Product or Mental Arithmetic derived from the teaching conducted by the Franchisee and to keep such premises open and adequately staffed at all such hours as are customary in Centre and not to use any other premises for all or any of such purposes without Franchisor’s prior written consent.",
        },
        {
          id: "schedule-training-vi",
          text: "Covenant to keep the System and Product required for the purpose of doing Mental Arithmetic properly stored and maintained under proper supervision and to take all reasonable precautions for their safety and to make good to the satisfaction of Franchisor of any loss of or damage or deterioration to the Products from whatever cause.",
        },
        {
          id: "schedule-training-vii",
          text: "Subject to the grant of permission of the local authority display in a conspicuous position on the premises of the Centre / office signs of a size, form, design and wording approved by Franchisor indicating that the Franchisee is the authorized Franchisee of Franchisor.",
        },
        {
          id: "schedule-training-viii",
          text: "Adhere strictly to the Student Fees and pricing of Product as determined by Franchisor from time to time and to exhibit a copy of the approved fee structure at a conspicuous place at the Centre.",
        },
        {
          id: "schedule-training-ix",
          text: "Shall not display at the Centre any materials and books, which are offensive or detrimental to the interest of Franchisor, the public or the students.",
        },
      ],
    },
  ],
};
