-- Create parent_messages table for real-time parent-franchise messaging
CREATE TABLE IF NOT EXISTS parent_messages (
  id SERIAL PRIMARY KEY,
  "studentId" INTEGER NOT NULL,
  "parentName" VARCHAR(255) NOT NULL,
  "studentName" VARCHAR(255) NOT NULL,
  "parentRollNo" VARCHAR(64) NOT NULL,
  "franchiseId" VARCHAR(255) NOT NULL,
  "recipientType" VARCHAR(50) NOT NULL DEFAULT 'franchise',
  "senderRole" VARCHAR(50) NOT NULL,
  content TEXT NOT NULL,
  "isRead" BOOLEAN DEFAULT false,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_parent_messages_franchise ON parent_messages ("franchiseId");
CREATE INDEX IF NOT EXISTS idx_parent_messages_student ON parent_messages ("studentId");
CREATE INDEX IF NOT EXISTS idx_parent_messages_created ON parent_messages ("createdAt");
