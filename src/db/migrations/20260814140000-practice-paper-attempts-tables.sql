CREATE TABLE student_practice_paper_attempts (
    id SERIAL PRIMARY KEY,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    "mappingId" INTEGER NOT NULL REFERENCES practice_paper_mappings(id) ON DELETE CASCADE,
    "questionPaperId" VARCHAR(64) NOT NULL,
    "questionPaperName" VARCHAR(255) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "completedAt" TIMESTAMP WITH TIME ZONE,
    "totalScore" INTEGER NOT NULL DEFAULT 0,
    "maxScore" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE student_practice_paper_attempt_sections (
    id SERIAL PRIMARY KEY,
    "attemptId" INTEGER NOT NULL REFERENCES student_practice_paper_attempts(id) ON DELETE CASCADE,
    "sectionId" VARCHAR(128) NOT NULL,
    "sectionName" VARCHAR(255) NOT NULL,
    "timeLimitSeconds" INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0,
    "maxScore" INTEGER NOT NULL DEFAULT 0,
    answers JSONB NOT NULL DEFAULT '[]',
    "submittedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE ("attemptId", "sectionId")
);

CREATE INDEX idx_practice_attempts_student ON student_practice_paper_attempts ("studentId");
CREATE INDEX idx_practice_attempts_student_paper ON student_practice_paper_attempts ("studentId", "mappingId", "questionPaperId");
CREATE INDEX idx_practice_attempt_sections_attempt ON student_practice_paper_attempt_sections ("attemptId");
