CREATE TABLE practice_paper_pricing_plans (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    "paidQuestionPapers" INTEGER NOT NULL DEFAULT 0,
    "bonusQuestionPapers" INTEGER NOT NULL DEFAULT 0,
    "priceInr" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP WITH TIME ZONE,
    "endsAt" TIMESTAMP WITH TIME ZONE,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE student_practice_paper_purchases (
    id SERIAL PRIMARY KEY,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    "franchiseId" VARCHAR(255) NOT NULL REFERENCES franchise(id) ON DELETE CASCADE,
    "planId" INTEGER REFERENCES practice_paper_pricing_plans(id) ON DELETE SET NULL,
    "paidQuestionPapers" INTEGER NOT NULL DEFAULT 0,
    "bonusQuestionPapers" INTEGER NOT NULL DEFAULT 0,
    "creditsGranted" INTEGER NOT NULL DEFAULT 0,
    "amountInr" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "paymentStatus" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "razorpayOrderId" VARCHAR(255),
    "razorpayPaymentId" VARCHAR(255),
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE student_practice_paper_unlocks (
    id SERIAL PRIMARY KEY,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    "purchaseId" INTEGER REFERENCES student_practice_paper_purchases(id) ON DELETE SET NULL,
    "mappingId" INTEGER NOT NULL REFERENCES practice_paper_mappings(id) ON DELETE CASCADE,
    "questionPaperId" VARCHAR(64) NOT NULL,
    "questionPaperName" VARCHAR(255) NOT NULL,
    "unlockedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE ("studentId", "mappingId", "questionPaperId")
);

CREATE TABLE student_practice_paper_balances (
    id SERIAL PRIMARY KEY,
    "studentId" INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
    "remainingCredits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_practice_pricing_plans_active ON practice_paper_pricing_plans ("isActive", "displayOrder");
CREATE INDEX idx_student_practice_purchases_student ON student_practice_paper_purchases ("studentId");
CREATE INDEX idx_student_practice_unlocks_student ON student_practice_paper_unlocks ("studentId");
