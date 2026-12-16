using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ImprovedToDo.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddListFolders : Migration
    {
        // LexoRankCalculator's digits, in order.
        private const string RankDigits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "DeleteListsWithFolder",
                table: "UserSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // On unless the user turns it off, like a user with no settings row.
            migrationBuilder.AddColumn<bool>(
                name: "RemoveEmptyFolders",
                table: "UserSettings",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<Guid>(
                name: "FolderId",
                table: "TodoLists",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LexoRank",
                table: "TodoLists",
                type: "text",
                nullable: false,
                defaultValue: "");

            // Ranks each user's lists in the order they had: two digits, the first
            // never "0" so there is always room for a list before them. That is
            // enough for 61 x 62 lists per user.
            migrationBuilder.Sql($"""
                UPDATE "TodoLists" AS l
                SET "LexoRank" =
                    substr('{RankDigits}', (r.n / 62)::int + 2, 1) ||
                    substr('{RankDigits}', (r.n % 62)::int + 1, 1)
                FROM (
                    SELECT "Id",
                           row_number() OVER (PARTITION BY "UserId" ORDER BY "Order", "Name", "Id") - 1 AS n
                    FROM "TodoLists"
                ) AS r
                WHERE l."Id" = r."Id";
                """);

            migrationBuilder.DropColumn(
                name: "Order",
                table: "TodoLists");

            migrationBuilder.CreateTable(
                name: "ListFolders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    LexoRank = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ListFolders", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ListFolders_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_TodoLists_FolderId",
                table: "TodoLists",
                column: "FolderId");

            migrationBuilder.CreateIndex(
                name: "IX_ListFolders_UserId",
                table: "ListFolders",
                column: "UserId");

            migrationBuilder.AddForeignKey(
                name: "FK_TodoLists_ListFolders_FolderId",
                table: "TodoLists",
                column: "FolderId",
                principalTable: "ListFolders",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Order",
                table: "TodoLists",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // Numbers each user's lists in the order the navigation panel showed
            // them, with a folder's lists where the folder was. "C" compares ranks
            // ordinally, as the app does.
            migrationBuilder.Sql("""
                UPDATE "TodoLists" AS l
                SET "Order" = r.n
                FROM (
                    SELECT t."Id",
                           (row_number() OVER (
                               PARTITION BY t."UserId"
                               ORDER BY COALESCE(f."LexoRank", t."LexoRank") COLLATE "C",
                                        t."LexoRank" COLLATE "C",
                                        t."Id"
                           ) - 1)::int AS n
                    FROM "TodoLists" AS t
                    LEFT JOIN "ListFolders" AS f ON f."Id" = t."FolderId"
                ) AS r
                WHERE l."Id" = r."Id";
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_TodoLists_ListFolders_FolderId",
                table: "TodoLists");

            migrationBuilder.DropTable(
                name: "ListFolders");

            migrationBuilder.DropIndex(
                name: "IX_TodoLists_FolderId",
                table: "TodoLists");

            migrationBuilder.DropColumn(
                name: "DeleteListsWithFolder",
                table: "UserSettings");

            migrationBuilder.DropColumn(
                name: "RemoveEmptyFolders",
                table: "UserSettings");

            migrationBuilder.DropColumn(
                name: "FolderId",
                table: "TodoLists");

            migrationBuilder.DropColumn(
                name: "LexoRank",
                table: "TodoLists");
        }
    }
}
