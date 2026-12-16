/** A list of tasks the user made. A task is in at most one list. */
export interface TodoListDto {
  id: string
  name: string
  /** Its place within its folder, or among the top-level items when in none */
  lexoRank: string
  /** The folder it is in; null when it is in none */
  folderId?: string | null
}

/** A group of lists in the navigation panel. Folders never hold other folders. */
export interface ListFolderDto {
  id: string
  name: string
  /** Its place among the folders and the lists outside them */
  lexoRank: string
}

/** Everything in the navigation panel's lists section, each part in order. */
export interface ListsDto {
  folders: ListFolderDto[]
  lists: TodoListDto[]
}

/** A new list goes last in its folder, or at the top level when folderId is left out. */
export interface CreateListRequest {
  name: string
  folderId?: string | null
}

/** Fields that are left out keep their current value. */
export interface UpdateListRequest {
  name?: string
}

/**
 * Where a list goes: into a folder, or to the top level when folderId is null,
 * between the items there it goes after and before. Null when first or last.
 */
export interface UpdateListPositionRequest {
  folderId: string | null
  beforeId: string | null
  afterId: string | null
}

/** Groups two lists into a new folder in the target's place, the target first. */
export interface CreateFolderRequest {
  name: string
  /** The list dropped onto, which must be outside any folder */
  targetListId: string
  /** The list dropped */
  listId: string
}

/** Fields that are left out keep their current value. */
export interface UpdateFolderRequest {
  name?: string
}

/** The top-level items it goes between; null when it goes first or last. */
export interface UpdateFolderPositionRequest {
  beforeId: string | null
  afterId: string | null
}
