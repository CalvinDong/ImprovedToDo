using Api.Dtos.Tasks;

// Each change returns the task the subtask belongs to, with all of its subtasks.
public interface ISubtaskService
{
    Task<TaskResponse> CreateSubtask(CreateSubtaskRequest request, Guid taskId, string userId, CancellationToken ct);
    Task<TaskResponse> UpdateSubtask(UpdateSubtaskRequest request, Guid taskId, Guid subtaskId, string userId, CancellationToken ct);
    Task<TaskResponse> UpdateSubtaskPosition(UpdateSubtaskPositionRequest request, Guid taskId, Guid subtaskId, string userId, CancellationToken ct);
    Task<TaskResponse> DeleteSubtask(Guid taskId, Guid subtaskId, string userId, CancellationToken ct);
}
