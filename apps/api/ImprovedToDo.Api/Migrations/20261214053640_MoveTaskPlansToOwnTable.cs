using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ImprovedToDo.Api.Migrations
{
    /// <inheritdoc />
    public partial class MoveTaskPlansToOwnTable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "TaskPlans",
                columns: table => new
                {
                    TaskId = table.Column<Guid>(type: "uuid", nullable: false),
                    WeekStart = table.Column<DateOnly>(type: "date", nullable: false),
                    PlannedDate = table.Column<DateOnly>(type: "date", nullable: true),
                    LexoRank = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TaskPlans", x => x.TaskId);
                    table.ForeignKey(
                        name: "FK_TaskPlans_TodoItems_TaskId",
                        column: x => x.TaskId,
                        principalTable: "TodoItems",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            // Each week starts out in the order its tasks had in the list of all tasks.
            migrationBuilder.Sql(
                """
                INSERT INTO "TaskPlans" ("TaskId", "WeekStart", "PlannedDate", "LexoRank")
                SELECT "Id", "PlannedWeekStart", "PlannedDate", "LexoRank"
                FROM "TodoItems"
                WHERE "PlannedWeekStart" IS NOT NULL;
                """);

            migrationBuilder.DropColumn(
                name: "PlannedDate",
                table: "TodoItems");

            migrationBuilder.DropColumn(
                name: "PlannedWeekStart",
                table: "TodoItems");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "PlannedDate",
                table: "TodoItems",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "PlannedWeekStart",
                table: "TodoItems",
                type: "date",
                nullable: true);

            // The separate order of each week is lost, as there was none before.
            migrationBuilder.Sql(
                """
                UPDATE "TodoItems"
                SET "PlannedWeekStart" = plan."WeekStart", "PlannedDate" = plan."PlannedDate"
                FROM "TaskPlans" AS plan
                WHERE plan."TaskId" = "TodoItems"."Id";
                """);

            migrationBuilder.DropTable(
                name: "TaskPlans");
        }
    }
}
