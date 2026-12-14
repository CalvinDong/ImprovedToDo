using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ImprovedToDo.Api.Migrations
{
    /// <inheritdoc />
    public partial class ChangeTaskDueDateToDate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Convert explicitly in UTC. A plain type change would use the database
            // session's time zone, which could shift the day.
            migrationBuilder.Sql(
                """
                ALTER TABLE "TodoItems" ALTER COLUMN "DueDate" TYPE date
                USING ("DueDate" AT TIME ZONE 'UTC')::date;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                ALTER TABLE "TodoItems" ALTER COLUMN "DueDate" TYPE timestamp with time zone
                USING ("DueDate"::timestamp AT TIME ZONE 'UTC');
                """);
        }
    }
}
