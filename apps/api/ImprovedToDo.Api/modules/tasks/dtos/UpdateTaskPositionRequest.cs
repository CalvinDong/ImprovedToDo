using System.Text.Json.Serialization;

namespace Api.Dtos.Tasks;

/// <summary>The separate orders a task has a place in.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<TaskOrder>))]
public enum TaskOrder
{
    All,
    Week
}

public sealed class UpdateTaskPositionRequest
{
    public TaskOrder Order { get; init; } = TaskOrder.All;
    public Guid? BeforeTaskId { get; init; }
    public Guid? AfterTaskId { get; init; }
}
