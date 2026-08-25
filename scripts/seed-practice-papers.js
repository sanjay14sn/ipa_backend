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

const mappingsToSeed = [
  {
    paper: 'A',
    stream: 'Regular',
    level: 'Level 1',
    ageGroup: 'A1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'A1', minAge: 7, maxAge: 9 },
      { name: 'A2', minAge: 10, maxAge: 11 },
      { name: 'A3', minAge: 12, maxAge: null }
    ]
  },
  {
    paper: 'B',
    stream: 'Regular',
    level: 'Level 2',
    ageGroup: 'B1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'B1', minAge: 7, maxAge: 9 },
      { name: 'B2', minAge: 9, maxAge: 11 },
      { name: 'B3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'C',
    stream: 'Regular',
    level: 'Level 3',
    ageGroup: 'C1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'C1', minAge: 7, maxAge: 9 },
      { name: 'C2', minAge: 9, maxAge: 11 },
      { name: 'C3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'D',
    stream: 'Regular',
    level: 'Level 4',
    ageGroup: 'D1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'D1', minAge: 7, maxAge: 9 },
      { name: 'D2', minAge: 9, maxAge: 11 },
      { name: 'D3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'E',
    stream: 'Regular',
    level: 'Level 5',
    ageGroup: 'E1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'E1', minAge: 7, maxAge: 9 },
      { name: 'E2', minAge: 9, maxAge: 11 },
      { name: 'E3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'F',
    stream: 'Regular',
    level: 'Level 6',
    ageGroup: 'F1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'F1', minAge: 7, maxAge: 9 },
      { name: 'F2', minAge: 9, maxAge: 11 },
      { name: 'F3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'G',
    stream: 'Regular',
    level: 'Level 7',
    ageGroup: 'G1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'G1', minAge: 7, maxAge: 9 },
      { name: 'G2', minAge: 9, maxAge: 11 },
      { name: 'G3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'H',
    stream: 'Regular',
    level: 'Level 8',
    ageGroup: 'H1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'H1', minAge: 7, maxAge: 9 },
      { name: 'H2', minAge: 9, maxAge: 11 },
      { name: 'H3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'I',
    stream: 'Regular',
    level: 'Level 9',
    ageGroup: 'I1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'I1', minAge: 7, maxAge: 9 },
      { name: 'I2', minAge: 9, maxAge: 11 },
      { name: 'I3', minAge: 11, maxAge: null }
    ]
  },
  {
    paper: 'J',
    stream: 'Regular',
    level: 'Level 10',
    ageGroup: 'J1',
    minAge: 7,
    maxAge: 9,
    subMappings: [
      { name: 'J1', minAge: 7, maxAge: 9 },
      { name: 'J2', minAge: 9, maxAge: 11 },
      { name: 'J3', minAge: 11, maxAge: null }
    ]
  }
];

async function main() {
  const client = createClient();
  
  await client.connect();
  console.log('Connected to database. Starting seeding practice paper mappings with ages...');
  
  for (const m of mappingsToSeed) {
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
