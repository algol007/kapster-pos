import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1796880520727 implements MigrationInterface {
    name = 'Init1796880520727'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TYPE "public"."user_role_enum" AS ENUM('OWNER', 'BARBER', 'CUSTOMER')
        `);
        await queryRunner.query(`
            CREATE TABLE "user" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "email" character varying NOT NULL,
                "passwordHash" character varying NOT NULL,
                "name" character varying NOT NULL,
                "phone" character varying,
                "role" "public"."user_role_enum" NOT NULL DEFAULT 'CUSTOMER',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE UNIQUE INDEX "IDX_e12875dfb3b1d92d7d7c5377e2" ON "user" ("email")
        `);
        await queryRunner.query(`
            CREATE TABLE "service" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying NOT NULL,
                "price" integer NOT NULL,
                "durationMin" integer NOT NULL DEFAULT '30',
                "commissionPercent" integer,
                "active" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_85a21558c006647cd76fdce044b" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "barber" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying NOT NULL,
                "commissionPercent" integer NOT NULL DEFAULT '40',
                "active" boolean NOT NULL DEFAULT true,
                "userId" uuid,
                CONSTRAINT "PK_393a066f1a87c8642e776ba7054" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TYPE "public"."transaction_method_enum" AS ENUM('CASH', 'QRIS', 'TRANSFER')
        `);
        await queryRunner.query(`
            CREATE TABLE "transaction" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "customerName" character varying,
                "method" "public"."transaction_method_enum" NOT NULL,
                "total" integer NOT NULL,
                "commission" integer NOT NULL,
                "voidedAt" TIMESTAMP WITH TIME ZONE,
                "voidReason" character varying,
                "voidedBy" uuid,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "barberId" uuid,
                CONSTRAINT "PK_89eadb93a89810556e1cbcd6ab9" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_83cb622ce2d74c56db3e0c29f1" ON "transaction" ("createdAt")
        `);
        await queryRunner.query(`
            CREATE TABLE "tx_item" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "name" character varying NOT NULL,
                "price" integer NOT NULL,
                "qty" integer NOT NULL,
                "commission" integer NOT NULL DEFAULT '0',
                "transactionId" uuid,
                CONSTRAINT "PK_19b29021b28459e81cb1cb3fba1" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TYPE "public"."booking_status_enum" AS ENUM('CONFIRMED', 'DONE', 'CANCELLED', 'NO_SHOW')
        `);
        await queryRunner.query(`
            CREATE TABLE "booking" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "startsAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "endsAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "status" "public"."booking_status_enum" NOT NULL DEFAULT 'CONFIRMED',
                "note" character varying,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "customerId" uuid,
                "barberId" uuid,
                "serviceId" uuid,
                CONSTRAINT "PK_49171efc69702ed84c812f33540" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "IDX_e8b76868727ed7e68ba1f9c628" ON "booking" ("startsAt")
        `);
        await queryRunner.query(`
            CREATE TABLE "barber_schedule" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "weekday" integer NOT NULL,
                "openMin" integer NOT NULL,
                "closeMin" integer NOT NULL,
                "barberId" uuid NOT NULL,
                CONSTRAINT "PK_70c53d80e844a852856b4571a2e" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE UNIQUE INDEX "IDX_ae6fc0d86705eb077e8ff38e40" ON "barber_schedule" ("barberId", "weekday")
        `);
        await queryRunner.query(`
            CREATE TABLE "time_off" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "startDate" date NOT NULL,
                "endDate" date NOT NULL,
                "reason" character varying,
                "barberId" uuid,
                CONSTRAINT "PK_e80a790cc96026d0f557a78f83d" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            ALTER TABLE "transaction"
            ADD CONSTRAINT "FK_68a5651570d3d933fff10ec5290" FOREIGN KEY ("barberId") REFERENCES "barber"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "tx_item"
            ADD CONSTRAINT "FK_4cd688b088386b873a5b60c56c4" FOREIGN KEY ("transactionId") REFERENCES "transaction"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "booking"
            ADD CONSTRAINT "FK_72e32d29a7de28b3c469f858d56" FOREIGN KEY ("customerId") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "booking"
            ADD CONSTRAINT "FK_082d9c1baab8cf65af011ec1203" FOREIGN KEY ("barberId") REFERENCES "barber"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "booking"
            ADD CONSTRAINT "FK_e812cafb996fae4e9636ffe294f" FOREIGN KEY ("serviceId") REFERENCES "service"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "barber_schedule"
            ADD CONSTRAINT "FK_0f8fea56a551097b9640b3f16ea" FOREIGN KEY ("barberId") REFERENCES "barber"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "time_off"
            ADD CONSTRAINT "FK_701b443d40dd250ed4329eb6c61" FOREIGN KEY ("barberId") REFERENCES "barber"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "time_off" DROP CONSTRAINT "FK_701b443d40dd250ed4329eb6c61"
        `);
        await queryRunner.query(`
            ALTER TABLE "barber_schedule" DROP CONSTRAINT "FK_0f8fea56a551097b9640b3f16ea"
        `);
        await queryRunner.query(`
            ALTER TABLE "booking" DROP CONSTRAINT "FK_e812cafb996fae4e9636ffe294f"
        `);
        await queryRunner.query(`
            ALTER TABLE "booking" DROP CONSTRAINT "FK_082d9c1baab8cf65af011ec1203"
        `);
        await queryRunner.query(`
            ALTER TABLE "booking" DROP CONSTRAINT "FK_72e32d29a7de28b3c469f858d56"
        `);
        await queryRunner.query(`
            ALTER TABLE "tx_item" DROP CONSTRAINT "FK_4cd688b088386b873a5b60c56c4"
        `);
        await queryRunner.query(`
            ALTER TABLE "transaction" DROP CONSTRAINT "FK_68a5651570d3d933fff10ec5290"
        `);
        await queryRunner.query(`
            DROP TABLE "time_off"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_ae6fc0d86705eb077e8ff38e40"
        `);
        await queryRunner.query(`
            DROP TABLE "barber_schedule"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_e8b76868727ed7e68ba1f9c628"
        `);
        await queryRunner.query(`
            DROP TABLE "booking"
        `);
        await queryRunner.query(`
            DROP TYPE "public"."booking_status_enum"
        `);
        await queryRunner.query(`
            DROP TABLE "tx_item"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_83cb622ce2d74c56db3e0c29f1"
        `);
        await queryRunner.query(`
            DROP TABLE "transaction"
        `);
        await queryRunner.query(`
            DROP TYPE "public"."transaction_method_enum"
        `);
        await queryRunner.query(`
            DROP TABLE "barber"
        `);
        await queryRunner.query(`
            DROP TABLE "service"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."IDX_e12875dfb3b1d92d7d7c5377e2"
        `);
        await queryRunner.query(`
            DROP TABLE "user"
        `);
        await queryRunner.query(`
            DROP TYPE "public"."user_role_enum"
        `);
    }

}
