require('dotenv').config();
const { Client } = require('pg');

function createClient() {
  return new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'ipa_new',
    ssl: process.env.DB_SSL !== 'false' ? { rejectUnauthorized: false } : false,
  });
}

const extraMappingsToSeed = [
  // Elementary Levels
  {
    paper: 'Z2 [ZEL]',
    stream: 'Elementary',
    level: 'Level 1',
    ageGroup: 'Z2 [ZEL]',
    minAge: null,
    maxAge: 4,
    subMappings: [
      { name: 'Z2 [ZEL]', minAge: null, maxAge: 4 },
      { name: 'Z2 [ZEL]', minAge: 6, maxAge: 7 },
      { name: 'Z2 [ZEL]', minAge: 8, maxAge: null }
    ]
  },
  {
    paper: 'K',
    stream: 'Elementary',
    level: 'Level 2',
    ageGroup: 'K1',
    minAge: null,
    maxAge: 5,
    subMappings: [
      { name: 'K1', minAge: null, maxAge: 5 },
      { name: 'K2', minAge: 7, maxAge: 8 },
      { name: 'K3', minAge: 9, maxAge: null }
    ]
  },
  {
    paper: 'L',
    stream: 'Elementary',
    level: 'Level 3',
    ageGroup: 'L1',
    minAge: null,
    maxAge: 5,
    subMappings: [
      { name: 'L1', minAge: null, maxAge: 5 },
      { name: 'L2', minAge: 7, maxAge: 8 },
      { name: 'L3', minAge: 9, maxAge: null }
    ]
  },
  {
    paper: 'M',
    stream: 'Elementary',
    level: 'Level 4',
    ageGroup: 'M 1',
    minAge: null,
    maxAge: 5,
    subMappings: [
      { name: 'M 1', minAge: null, maxAge: 5 },
      { name: 'M 2', minAge: 7, maxAge: 8 },
      { name: 'M3', minAge: 9, maxAge: null }
    ]
  },
  {
    paper: 'N',
    stream: 'Elementary',
    level: 'Level 5',
    ageGroup: 'N1',
    minAge: null,
    maxAge: 5,
    subMappings: [
      { name: 'N1', minAge: null, maxAge: 5 },
      { name: 'N2', minAge: 7, maxAge: 8 },
      { name: 'N3', minAge: 9, maxAge: null }
    ]
  },
  {
    paper: 'O',
    stream: 'Elementary',
    level: 'Level 6',
    ageGroup: 'O1',
    minAge: null,
    maxAge: 5,
    subMappings: [
      { name: 'O1', minAge: null, maxAge: 5 },
      { name: 'O2', minAge: 7, maxAge: 8 },
      { name: 'O3', minAge: 9, maxAge: null }
    ]
  },
  // Grand Levels
  {
    paper: 'GL1',
    stream: 'Grandmaster',
    level: 'Level 1',
    ageGroup: 'A1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'A1', minAge: 7, maxAge: 9 }
    ]
  },
  {
    paper: 'GL2',
    stream: 'Grandmaster',
    level: 'Level 2',
    ageGroup: 'A2',
    minAge: 10,
    maxAge: 11,
    subMappings: [
      { name: 'A2', minAge: 10, maxAge: 11 }
    ]
  },
  {
    paper: 'GL3',
    stream: 'Grandmaster',
    level: 'Level 3',
    ageGroup: 'A3',
    minAge: 12,
    maxAge: null,
    subMappings: [
      { name: 'A3', minAge: 12, maxAge: null }
    ]
  }
];

async function main() {
  const client = createClient();
  
  await client.connect();
  console.log('Connected to database. Starting seeding extra practice paper mappings (Elementary & Grand Levels)...');
  
  for (const m of extraMappingsToSeed) {
    const subMappingsJson = JSON.stringify(m.subMappings);
    
    // We want to force update the fields if they already exist, so we update everything
    const checkRes = await client.query(
      'SELECT id FROM practice_paper_mappings WHERE paper = $1 AND stream = $2 AND level = $3',
      [m.paper, m.stream, m.level]
    );
    
    if (checkRes.rows.length > 0) {
      const existingId = checkRes.rows[0].id;
      console.log(`Updating Paper ${m.paper} (ID: ${existingId}) with age mappings...`);
      await client.query(
        `UPDATE practice_paper_mappings 
         SET "ageGroup" = $1, "minAge" = $2, "maxAge" = $3, "subMappings" = $4, "updatedAt" = NOW() 
         WHERE id = $5`,
        [m.ageGroup, m.minAge, m.maxAge, subMappingsJson, existingId]
      );
    } else {
      console.log(`Creating new Paper ${m.paper} with age mappings...`);
      await client.query(
        `INSERT INTO practice_paper_mappings 
          (paper, program, stream, level, "ageGroup", "minAge", "maxAge", "subMappings", questions, "createdAt", "updatedAt") 
         VALUES 
          ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())`,
        [m.paper, 'Abacus', m.stream, m.level, m.ageGroup, m.minAge, m.maxAge, subMappingsJson, JSON.stringify([])]
      );
    }
  }
  
  console.log('Seeding completed successfully!');
  await client.end();
}

main().catch(console.error);
