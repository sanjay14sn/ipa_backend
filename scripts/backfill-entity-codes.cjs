/**
 * Backfill entity codes for franchise, students, and course_instructor rows.
 *
 * Steps:
 *   1. Seed program.code = 'AB' for Abacus programs (idempotent).
 *   2. Backfill franchise: assign stateCode, districtCode, districtRoll,
 *      franchiseRoll, and code for rows where code IS NULL.
 *   3. Backfill students: assign programCode, franchiseCode, rollSeq, code,
 *      and rollNo for rows where code IS NULL.
 *   4. Backfill course_instructor: assign programCode, stateCode, rollSeq,
 *      and instructorCode for rows where instructorCode IS NULL.
 *   5. Seed counters table with MAX values so live allocation continues.
 *
 * Idempotent: skips rows that already have their code set.
 *
 * Usage (from ipa-new root):
 *   node scripts/backfill-entity-codes.cjs
 *   # or: bun run backfill:entity-codes
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME
 */

require('dotenv').config();

const { Client } = require('pg');

// ---------------------------------------------------------------------------
// State/district code map — mirrors src/shared-kernel/ids/state-district-codes.ts
// ---------------------------------------------------------------------------
const STATE_DISTRICT_MAP = {
  "Tamil Nadu": {
    code: "TN",
    cities: {
      Chennai: "CHE",
      Coimbatore: "CBE",
      Madurai: "MDU",
      Salem: "SLM",
      Trichy: "TRY",
      Tirunelveli: "TVL",
      Tiruppur: "TPR",
      Vellore: "VLR",
      Erode: "ERD",
      Thoothukudi: "TUT",
    },
  },
  Karnataka: {
    code: "KA",
    cities: {
      Bengaluru: "BLR",
      Mysuru: "MYS",
      Hubli: "HBL",
      Mangaluru: "MNG",
      Belagavi: "BLG",
    },
  },
  Maharashtra: {
    code: "MH",
    cities: {
      Mumbai: "MUM",
      Pune: "PUN",
      Nagpur: "NGP",
      Aurangabad: "AUR",
      Nashik: "NSK",
    },
  },
  Delhi: {
    code: "DL",
    cities: {
      "New Delhi": "NDL",
      Delhi: "DEL",
    },
  },
  Telangana: {
    code: "TS",
    cities: {
      Hyderabad: "HYD",
      Warangal: "WGL",
      Karimnagar: "KRM",
    },
  },
  "Andhra Pradesh": {
    code: "AP",
    cities: {
      Visakhapatnam: "VSK",
      Vijayawada: "VJW",
      Guntur: "GNT",
    },
  },
  Kerala: {
    code: "KL",
    cities: {
      Thiruvananthapuram: "TVM",
      Kochi: "KCH",
      Kozhikode: "KZD",
      Thrissur: "TCR",
    },
  },
  Gujarat: {
    code: "GJ",
    cities: {
      Ahmedabad: "AMD",
      Surat: "SRT",
      Vadodara: "VAD",
      Rajkot: "RJK",
    },
  },
  Rajasthan: {
    code: "RJ",
    cities: {
      Jaipur: "JPR",
      Jodhpur: "JDP",
      Udaipur: "UDP",
      Kota: "KTA",
    },
  },
  "Uttar Pradesh": {
    code: "UP",
    cities: {
      Lucknow: "LKO",
      Kanpur: "KNP",
      Agra: "AGR",
      Varanasi: "VNS",
      Allahabad: "ALD",
    },
  },
  "West Bengal": {
    code: "WB",
    cities: {
      Kolkata: "KOL",
      Howrah: "HWR",
      Durgapur: "DGP",
    },
  },
  Punjab: {
    code: "PB",
    cities: {
      Chandigarh: "CDG",
      Ludhiana: "LDH",
      Amritsar: "AMR",
    },
  },
  Haryana: {
    code: "HR",
    cities: {
      Gurugram: "GGM",
      Faridabad: "FBD",
      Rohtak: "RTK",
    },
  },
  "Madhya Pradesh": {
    code: "MP",
    cities: {
      Bhopal: "BPL",
      Indore: "IND",
      Jabalpur: "JBP",
    },
  },
  Odisha: {
    code: "OD",
    cities: {
      Bhubaneswar: "BBS",
      Cuttack: "CTK",
    },
  },
  Assam: {
    code: "AS",
    cities: {
      Guwahati: "GUW",
      Silchar: "SLC",
    },
  },
  Jharkhand: {
    code: "JH",
    cities: {
      Ranchi: "RNC",
      Jamshedpur: "JSR",
    },
  },
  Bihar: {
    code: "BR",
    cities: {
      Patna: "PAT",
      Gaya: "GAY",
    },
  },
  Chhattisgarh: {
    code: "CG",
    cities: {
      Raipur: "RPR",
      Bilaspur: "BSP",
    },
  },
  Uttarakhand: {
    code: "UK",
    cities: {
      Dehradun: "DDN",
      Haridwar: "HRW",
    },
  },
  "Himachal Pradesh": {
    code: "HP",
    cities: {
      Shimla: "SML",
      Manali: "MNL",
    },
  },
  Goa: {
    code: "GA",
    cities: {
      Panaji: "PNJ",
      Margao: "MGO",
    },
  },
  Puducherry: {
    code: "PY",
    cities: {
      Puducherry: "PDY",
    },
  },
  Manipur: {
    code: "MN",
    cities: {
      Imphal: "IMP",
    },
  },
};

/** Strip spaces and non-alphanumeric characters, uppercase. */
function normalize(name) {
  return name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function resolveStateCode(stateName) {
  const entry = STATE_DISTRICT_MAP[stateName];
  if (entry) return entry.code;
  const norm = normalize(stateName);
  const code = norm.length >= 2 ? norm.slice(0, 2) : (norm + 'X').slice(0, 2);
  const result = code.padEnd(2, 'X');
  console.warn(`[backfill] Unknown state "${stateName}" — using fallback code "${result}"`);
  return result;
}

function resolveDistrictCode(stateName, cityName) {
  const entry = STATE_DISTRICT_MAP[stateName];
  if (entry) {
    const cityCode = entry.cities[cityName];
    if (cityCode) return cityCode;
  }
  const norm = normalize(cityName);
  const code = norm.length >= 3 ? norm.slice(0, 3) : norm.padEnd(3, 'X');
  console.warn(`[backfill] Unknown city "${cityName}" in state "${stateName}" — using fallback code "${code}"`);
  return code;
}

// ---------------------------------------------------------------------------

async function main() {
  const sslEnabled = process.env.DB_SSL === 'true';
  const client = new Client({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 5432,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: sslEnabled ? { rejectUnauthorized: false } : false,
  });
  await client.connect();
  console.log(`[backfill] connected to ${process.env.DB_NAME}`);

  try {
    await client.query('BEGIN');

    // ------------------------------------------------------------------
    // Step 1: Seed program.code = 'AB' for Abacus programs
    // ------------------------------------------------------------------
    console.log('[backfill] step 1: seeding program codes...');
    const programSeed = await client.query(
      `UPDATE program SET code = 'AB' WHERE name ILIKE '%abacus%' AND (code IS NULL OR code = '')`,
    );
    console.log(`[backfill] step 1: updated ${programSeed.rowCount} program(s) with code=AB`);

    // Build a programId -> code lookup map for use in later steps
    const { rows: programs } = await client.query(`SELECT id, code FROM program WHERE code IS NOT NULL`);
    const programCodeMap = {};
    for (const p of programs) {
      programCodeMap[p.id] = p.code;
    }

    // ------------------------------------------------------------------
    // Step 2: Backfill franchise
    // ------------------------------------------------------------------
    console.log('[backfill] step 2: backfilling franchise codes...');
    const { rows: franchises } = await client.query(
      `SELECT id, state, city, "createdAt" FROM franchise WHERE code IS NULL ORDER BY "createdAt" ASC`,
    );
    console.log(`[backfill] step 2: ${franchises.length} franchise(s) to process`);

    // Track per-district counters (stateCode/districtCode -> count)
    const districtCounters = {};
    let globalFranchiseRoll = 0;

    // Also need to know the current max franchiseRoll for already-coded rows
    // so we start the global counter after them
    const { rows: maxRollRows } = await client.query(
      `SELECT COALESCE(MAX("franchiseRoll"), 0) AS max FROM franchise WHERE code IS NOT NULL`,
    );
    globalFranchiseRoll = Number(maxRollRows[0].max);

    // And build district counters from already-coded rows
    const { rows: existingDistrictCounts } = await client.query(
      `SELECT "stateCode", "districtCode", COALESCE(MAX("districtRoll"), 0) AS max
       FROM franchise
       WHERE code IS NOT NULL AND "stateCode" IS NOT NULL AND "districtCode" IS NOT NULL
       GROUP BY "stateCode", "districtCode"`,
    );
    for (const row of existingDistrictCounts) {
      districtCounters[`${row.stateCode}/${row.districtCode}`] = Number(row.max);
    }

    // Build a franchiseId -> franchiseRoll map (includes already-coded + newly coded)
    const franchiseRollMap = {};

    // Load already-coded franchises into map
    const { rows: codedFranchises } = await client.query(
      `SELECT id, "franchiseRoll" FROM franchise WHERE code IS NOT NULL AND "franchiseRoll" IS NOT NULL`,
    );
    for (const f of codedFranchises) {
      franchiseRollMap[f.id] = f.franchiseRoll;
    }

    let franchiseUpdates = 0;
    for (const franchise of franchises) {
      const stateCode = resolveStateCode(franchise.state || '');
      const districtCode = resolveDistrictCode(franchise.state || '', franchise.city || '');
      const districtKey = `${stateCode}/${districtCode}`;

      districtCounters[districtKey] = (districtCounters[districtKey] || 0) + 1;
      const districtRoll = districtCounters[districtKey];
      globalFranchiseRoll += 1;
      const franchiseRoll = globalFranchiseRoll;

      const code = `IPA/${stateCode}/${districtCode}/${districtRoll.toString().padStart(3, '0')}/${franchiseRoll.toString().padStart(3, '0')}`;

      await client.query(
        `UPDATE franchise
         SET code = $1, "stateCode" = $2, "districtCode" = $3,
             "districtRoll" = $4, "franchiseRoll" = $5
         WHERE id = $6`,
        [code, stateCode, districtCode, districtRoll, franchiseRoll, franchise.id],
      );
      franchiseRollMap[franchise.id] = franchiseRoll;
      franchiseUpdates += 1;
    }
    console.log(`[backfill] step 2: updated ${franchiseUpdates} franchise(s)`);

    // ------------------------------------------------------------------
    // Step 3: Backfill students
    // ------------------------------------------------------------------
    console.log('[backfill] step 3: backfilling student codes...');

    // Get all franchise IDs (in createdAt order) to iterate
    const { rows: allFranchises } = await client.query(
      `SELECT id FROM franchise ORDER BY "createdAt" ASC`,
    );

    // Track per-franchise rollSeq counters from already-coded students
    const studentFranchiseCounters = {};
    const { rows: existingStudentMaxes } = await client.query(
      `SELECT "franchiseId", COALESCE(MAX("rollSeq"), 0) AS max
       FROM students
       WHERE code IS NOT NULL AND "rollSeq" IS NOT NULL
       GROUP BY "franchiseId"`,
    );
    for (const row of existingStudentMaxes) {
      studentFranchiseCounters[row.franchiseId] = Number(row.max);
    }

    let studentUpdates = 0;
    for (const { id: franchiseId } of allFranchises) {
      const { rows: students } = await client.query(
        `SELECT id, "programId", "franchiseId"
         FROM students
         WHERE "franchiseId" = $1 AND code IS NULL
         ORDER BY "createdAt" ASC`,
        [franchiseId],
      );
      if (students.length === 0) continue;

      const franchiseRoll = franchiseRollMap[franchiseId];
      if (!franchiseRoll) {
        console.warn(`[backfill] step 3: franchise ${franchiseId} has no franchiseRoll — skipping its students`);
        continue;
      }
      const franchiseCode = franchiseRoll.toString().padStart(3, '0');

      for (const student of students) {
        const programCode = programCodeMap[student.programId];
        if (!programCode) {
          console.warn(`[backfill] step 3: student ${student.id} has programId=${student.programId} with no code — skipping`);
          continue;
        }

        studentFranchiseCounters[franchiseId] = (studentFranchiseCounters[franchiseId] || 0) + 1;
        const rollSeq = studentFranchiseCounters[franchiseId];

        const code = `ST/${programCode}/${franchiseCode}/${rollSeq.toString().padStart(5, '0')}`;

        await client.query(
          `UPDATE students
           SET code = $1, "programCode" = $2, "franchiseCode" = $3,
               "rollSeq" = $4, "rollNo" = $1
           WHERE id = $5`,
          [code, programCode, franchiseCode, rollSeq, student.id],
        );
        studentUpdates += 1;
      }
    }
    console.log(`[backfill] step 3: updated ${studentUpdates} student(s)`);

    // ------------------------------------------------------------------
    // Step 4: Backfill course_instructor
    // ------------------------------------------------------------------
    console.log('[backfill] step 4: backfilling course_instructor codes...');

    // Need stateCode from franchise for each CI — JOIN via the franchise table
    const { rows: ciRows } = await client.query(
      `SELECT ci.id, ci."programId", ci."franchiseId", f."stateCode", ci."createdAt"
       FROM course_instructor ci
       JOIN franchise f ON f.id = ci."franchiseId"
       WHERE ci."rollSeq" IS NULL
       ORDER BY ci."programId" ASC, f."stateCode" ASC, ci."createdAt" ASC`,
    );
    console.log(`[backfill] step 4: ${ciRows.length} course_instructor(s) to process`);

    // Track per-programCode/stateCode counters from already-coded CIs
    const ciCounters = {};
    const { rows: existingCiMaxes } = await client.query(
      `SELECT "programCode", "stateCode", COALESCE(MAX("rollSeq"), 0) AS max
       FROM course_instructor
       WHERE "rollSeq" IS NOT NULL AND "programCode" IS NOT NULL AND "stateCode" IS NOT NULL
       GROUP BY "programCode", "stateCode"`,
    );
    for (const row of existingCiMaxes) {
      ciCounters[`${row.programCode}/${row.stateCode}`] = Number(row.max);
    }

    let ciUpdates = 0;
    for (const ci of ciRows) {
      const programCode = programCodeMap[ci.programId];
      if (!programCode) {
        console.warn(`[backfill] step 4: CI ${ci.id} has programId=${ci.programId} with no code — skipping`);
        continue;
      }
      const stateCode = ci.stateCode;
      if (!stateCode) {
        console.warn(`[backfill] step 4: CI ${ci.id} franchise has no stateCode — skipping`);
        continue;
      }

      const ciKey = `${programCode}/${stateCode}`;
      ciCounters[ciKey] = (ciCounters[ciKey] || 0) + 1;
      const rollSeq = ciCounters[ciKey];

      const code = `CI/${programCode}/${stateCode}/${rollSeq.toString().padStart(3, '0')}`;

      await client.query(
        `UPDATE course_instructor
         SET "instructorCode" = $1, "programCode" = $2, "stateCode" = $3, "rollSeq" = $4
         WHERE id = $5`,
        [code, programCode, stateCode, rollSeq, ci.id],
      );
      ciUpdates += 1;
    }
    console.log(`[backfill] step 4: updated ${ciUpdates} course_instructor(s)`);

    // ------------------------------------------------------------------
    // Step 5: Seed counters table
    // ------------------------------------------------------------------
    console.log('[backfill] step 5: seeding counters table...');

    // franchise:global / ALL
    await client.query(
      `INSERT INTO counters (scope, key, value)
       SELECT 'franchise:global', 'ALL', COALESCE(MAX("franchiseRoll"), 0) FROM franchise
       ON CONFLICT (scope, key) DO UPDATE SET value = EXCLUDED.value`,
    );

    // franchise:district per stateCode/districtCode
    await client.query(
      `INSERT INTO counters (scope, key, value)
       SELECT 'franchise:district', "stateCode" || '/' || "districtCode", COALESCE(MAX("districtRoll"), 0)
       FROM franchise
       WHERE "stateCode" IS NOT NULL AND "districtCode" IS NOT NULL
       GROUP BY "stateCode", "districtCode"
       ON CONFLICT (scope, key) DO UPDATE SET value = EXCLUDED.value`,
    );

    // student:franchise per franchiseId
    await client.query(
      `INSERT INTO counters (scope, key, value)
       SELECT 'student:franchise', "franchiseId", COALESCE(MAX("rollSeq"), 0)
       FROM students
       WHERE "rollSeq" IS NOT NULL
       GROUP BY "franchiseId"
       ON CONFLICT (scope, key) DO UPDATE SET value = EXCLUDED.value`,
    );

    // ci:program-state per programCode/stateCode
    await client.query(
      `INSERT INTO counters (scope, key, value)
       SELECT 'ci:program-state', "programCode" || '/' || "stateCode", COALESCE(MAX("rollSeq"), 0)
       FROM course_instructor
       WHERE "programCode" IS NOT NULL AND "stateCode" IS NOT NULL
       GROUP BY "programCode", "stateCode"
       ON CONFLICT (scope, key) DO UPDATE SET value = EXCLUDED.value`,
    );

    console.log('[backfill] step 5: counters seeded');

    await client.query('COMMIT');
    console.log('[backfill] done');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
