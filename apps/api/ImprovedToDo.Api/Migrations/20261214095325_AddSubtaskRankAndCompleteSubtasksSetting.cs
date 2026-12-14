using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ImprovedToDo.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSubtaskRankAndCompleteSubtasksSetting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Order",
                table: "TodoSubItems");

            migrationBuilder.AddColumn<bool>(
                name: "CompleteSubtasksWithTask",
                table: "UserSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AlterColumn<DateOnly>(
                name: "DueDate",
                table: "TodoSubItems",
                type: "date",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LexoRank",
                table: "TodoSubItems",
                type: "text",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CompleteSubtasksWithTask",
                table: "UserSettings");

            migrationBuilder.DropColumn(
                name: "LexoRank",
                table: "TodoSubItems");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "DueDate",
                table: "TodoSubItems",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateOnly),
                oldType: "date",
                oldNullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Order",
                table: "TodoSubItems",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }
    }
}
