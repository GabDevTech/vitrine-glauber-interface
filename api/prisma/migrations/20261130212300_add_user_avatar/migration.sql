-- AlterEnum
ALTER TYPE "MediaKind" ADD VALUE IF NOT EXISTS 'user_avatar';

-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatarMediaId" BIGINT;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_avatarMediaId_fkey'
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_avatarMediaId_fkey"
      FOREIGN KEY ("avatarMediaId") REFERENCES "media"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
