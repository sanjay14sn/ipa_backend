-- Up Migration
CREATE TABLE competitions (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    "baseFee" DECIMAL(10, 2) NOT NULL,
    "closingDate" TIMESTAMP WITH TIME ZONE NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'BOTH',
    "bothDiscountAmount" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "practicePaperCost" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    status VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
    "createdBy" INTEGER NOT NULL,
    "updatedBy" INTEGER,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE franchise_competitions (
    id SERIAL PRIMARY KEY,
    "competitionId" INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    "franchiseId" VARCHAR(255) NOT NULL REFERENCES franchise(id) ON DELETE CASCADE,
    "markupFee" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" INTEGER NOT NULL,
    "updatedBy" INTEGER,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    UNIQUE("competitionId", "franchiseId")
);

CREATE TABLE student_competition_registrations (
    id SERIAL PRIMARY KEY,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    "franchiseId" VARCHAR(255) NOT NULL REFERENCES franchise(id) ON DELETE CASCADE,
    "competitionId" INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    "registrationDate" TIMESTAMP WITH TIME ZONE NOT NULL,
    "typeSelected" VARCHAR(50) NOT NULL,
    "includePracticePaper" BOOLEAN NOT NULL DEFAULT false,
    "totalFeePaid" DECIMAL(10, 2) NOT NULL,
    "paymentStatus" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "completedLevelId" INTEGER REFERENCES levels(id) ON DELETE SET NULL,
    "razorpayOrderId" VARCHAR(255),
    "razorpayPaymentId" VARCHAR(255),
    "createdBy" INTEGER NOT NULL,
    "updatedBy" INTEGER,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    UNIQUE("studentId", "competitionId")
);

-- Down Migration
/*
DROP TABLE student_competition_registrations;
DROP TABLE franchise_competitions;
DROP TABLE competitions;
*/