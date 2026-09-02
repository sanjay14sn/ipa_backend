-- Up Migration
CREATE TABLE certificate_requests (
    id SERIAL PRIMARY KEY,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    "franchiseId" VARCHAR(255) NOT NULL REFERENCES franchise(id) ON DELETE CASCADE,
    "competitionId" INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    "registrationId" INTEGER NOT NULL REFERENCES student_competition_registrations(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "adminNote" TEXT,
    "actionedBy" INTEGER,
    "actionedAt" TIMESTAMP WITH TIME ZONE,
    "createdBy" INTEGER NOT NULL,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    UNIQUE("studentId", "competitionId")
);

-- Down Migration
/*
DROP TABLE certificate_requests;
*/
