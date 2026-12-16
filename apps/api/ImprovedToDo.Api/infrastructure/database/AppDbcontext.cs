using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

public class AppDbContext : IdentityDbContext<ApplicationUser>
{
    public AppDbContext(DbContextOptions<AppDbContext> options)
        : base(options) { }

    public DbSet<TodoList> TodoLists => Set<TodoList>();
    public DbSet<ListFolder> ListFolders => Set<ListFolder>();
    public DbSet<TodoItem> TodoItems => Set<TodoItem>();
    public DbSet<TaskPlan> TaskPlans => Set<TaskPlan>();
    public DbSet<UserSettings> UserSettings => Set<UserSettings>();
    public DbSet<TodoSubItem> TodoSubItems => Set<TodoSubItem>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<TodoItemTag> TodoItemTags => Set<TodoItemTag>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.UseOpenIddict();

        builder.Entity<TodoList>()
            .HasMany(l => l.Items)
            .WithOne(i => i.TodoList)
            .HasForeignKey(i => i.TodoListId)
            .OnDelete(DeleteBehavior.Cascade);

        // The services decide what happens to a folder's lists when it goes; this
        // only keeps the database consistent if a folder is removed some other way.
        builder.Entity<ListFolder>()
            .HasMany(f => f.Lists)
            .WithOne(l => l.Folder)
            .HasForeignKey(l => l.FolderId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.Entity<TodoItem>()
            .HasMany(i => i.SubItems)
            .WithOne(s => s.TodoItem)
            .HasForeignKey(s => s.TodoItemId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Entity<UserSettings>()
            .HasKey(x => x.UserId);

        builder.Entity<UserSettings>()
            .HasOne<ApplicationUser>()
            .WithOne()
            .HasForeignKey<UserSettings>(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Entity<TaskPlan>()
            .HasKey(x => x.TaskId);

        builder.Entity<TodoItem>()
            .HasOne(i => i.Plan)
            .WithOne()
            .HasForeignKey<TaskPlan>(p => p.TaskId)
            .OnDelete(DeleteBehavior.Cascade);

        // Otherwise a task loaded without its plan would look like an unplanned one.
        builder.Entity<TodoItem>()
            .Navigation(i => i.Plan)
            .AutoInclude();

        // Every task is returned with its subtasks, so they are always loaded with it.
        builder.Entity<TodoItem>()
            .Navigation(i => i.SubItems)
            .AutoInclude();

        builder.Entity<TodoItemTag>()
            .HasKey(x => new { x.TodoItemId, x.TagId });

        builder.Entity<TodoItemTag>()
            .HasOne(x => x.TodoItem)
            .WithMany(i => i.TodoItemTags)
            .HasForeignKey(x => x.TodoItemId);

        builder.Entity<TodoItemTag>()
            .HasOne(x => x.Tag)
            .WithMany(t => t.TodoItemTags)
            .HasForeignKey(x => x.TagId);
    }
}