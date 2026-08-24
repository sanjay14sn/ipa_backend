BEGIN;

CREATE TABLE learning_books (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    "programId" INTEGER NOT NULL REFERENCES program(id) ON DELETE RESTRICT,
    "levelId" INTEGER NOT NULL REFERENCES levels(id) ON DELETE RESTRICT,
    subject VARCHAR(120) NOT NULL,
    "totalPages" INTEGER NOT NULL CHECK ("totalPages" > 0),
    description TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" INTEGER,
    "updatedBy" INTEGER,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE learning_book_chapters (
    id SERIAL PRIMARY KEY,
    "bookId" INTEGER NOT NULL REFERENCES learning_books(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    "pageFrom" INTEGER NOT NULL CHECK ("pageFrom" > 0),
    "pageTo" INTEGER NOT NULL CHECK ("pageTo" >= "pageFrom"),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_learning_book_chapters_book ON learning_book_chapters("bookId");

CREATE TABLE learning_student_batches (
    id SERIAL PRIMARY KEY,
    "franchiseId" VARCHAR(255) NOT NULL REFERENCES franchise(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    "levelId" INTEGER REFERENCES levels(id) ON DELETE SET NULL,
    "coordinatorInstructorId" INTEGER REFERENCES course_instructor(id) ON DELETE SET NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" INTEGER,
    "updatedBy" INTEGER,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_learning_student_batches_franchise ON learning_student_batches("franchiseId");

CREATE TABLE learning_batch_students (
    id SERIAL PRIMARY KEY,
    "batchId" INTEGER NOT NULL REFERENCES learning_student_batches(id) ON DELETE CASCADE,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE("batchId", "studentId")
);

CREATE INDEX idx_learning_batch_students_batch ON learning_batch_students("batchId");
CREATE INDEX idx_learning_batch_students_student ON learning_batch_students("studentId");

CREATE TABLE learning_assignments (
    id SERIAL PRIMARY KEY,
    "franchiseId" VARCHAR(255) NOT NULL REFERENCES franchise(id) ON DELETE CASCADE,
    "bookId" INTEGER NOT NULL REFERENCES learning_books(id) ON DELETE RESTRICT,
    "chapterId" INTEGER REFERENCES learning_book_chapters(id) ON DELETE SET NULL,
    "pageFrom" INTEGER NOT NULL CHECK ("pageFrom" > 0),
    "pageTo" INTEGER NOT NULL CHECK ("pageTo" >= "pageFrom"),
    "targetType" VARCHAR(20) NOT NULL CHECK ("targetType" IN ('INDIVIDUAL', 'BATCH')),
    "batchId" INTEGER REFERENCES learning_student_batches(id) ON DELETE SET NULL,
    "assignedDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    instructions TEXT,
    priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL', 'IMPORTANT')),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED', 'COMPLETED')),
    "createdBy" INTEGER,
    "updatedBy" INTEGER,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_learning_assignments_franchise ON learning_assignments("franchiseId");
CREATE INDEX idx_learning_assignments_book ON learning_assignments("bookId");
CREATE INDEX idx_learning_assignments_status ON learning_assignments(status);

CREATE TABLE learning_assignment_students (
    id SERIAL PRIMARY KEY,
    "assignmentId" INTEGER NOT NULL REFERENCES learning_assignments(id) ON DELETE CASCADE,
    "studentId" INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED')),
    "completedAt" TIMESTAMP WITH TIME ZONE,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE("assignmentId", "studentId")
);

CREATE INDEX idx_learning_assignment_students_assignment ON learning_assignment_students("assignmentId");
CREATE INDEX idx_learning_assignment_students_student ON learning_assignment_students("studentId");

COMMIT;
