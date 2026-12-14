using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ImprovedToDo.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddTaskPlanning : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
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
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PlannedDate",
                table: "TodoItems");

            migrationBuilder.DropColumn(
                name: "PlannedWeekStart",
                table: "TodoItems");
        }
    }
}
