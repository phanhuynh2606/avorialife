-- CreateTable
CREATE TABLE "KioskLease" (
    "id" TEXT NOT NULL,
    "week" TIMESTAMP(3) NOT NULL,
    "slot" INTEGER NOT NULL,
    "guildId" TEXT NOT NULL,
    "cursor" TIMESTAMP(3) NOT NULL,
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "gross" INTEGER NOT NULL DEFAULT 0,
    "paid" INTEGER NOT NULL DEFAULT 0,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "KioskLease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskLot" (
    "id" SERIAL NOT NULL,
    "leaseId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "KioskLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskEntry" (
    "id" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "actor" TEXT,
    "delta" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KioskLease_closed_week_idx" ON "KioskLease"("closed", "week");

-- CreateIndex
CREATE UNIQUE INDEX "KioskLease_week_slot_key" ON "KioskLease"("week", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "KioskLease_week_guildId_key" ON "KioskLease"("week", "guildId");

-- CreateIndex
CREATE INDEX "KioskLot_leaseId_id_idx" ON "KioskLot"("leaseId", "id");

-- CreateIndex
CREATE INDEX "KioskEntry_leaseId_idx" ON "KioskEntry"("leaseId");

-- AddForeignKey
ALTER TABLE "KioskLot" ADD CONSTRAINT "KioskLot_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "KioskLease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskEntry" ADD CONSTRAINT "KioskEntry_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "KioskLease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "KioskLease" ADD CHECK ("slot" BETWEEN 1 AND 6 AND "gross" >= 0 AND "paid" BETWEEN 0 AND "gross"), ADD FOREIGN KEY ("guildId") REFERENCES guilds(id);
ALTER TABLE "KioskLot" ADD CHECK ("price" > 0 AND "quantity" >= 0), ADD FOREIGN KEY ("playerId") REFERENCES players(id);
