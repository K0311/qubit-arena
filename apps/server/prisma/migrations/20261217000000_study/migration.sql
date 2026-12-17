-- CreateTable
CREATE TABLE "study_participants" (
    "code" TEXT NOT NULL,
    "record" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "study_participants_pkey" PRIMARY KEY ("code")
);
