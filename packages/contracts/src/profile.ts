/** The signed-in user's own account details. */
export interface ProfileDto {
  displayName: string
  email: string
  /** When the account was made; null for accounts made before this was recorded */
  createdAtUtc?: string | null
}

/** Fields that are left out keep their current value. */
export interface UpdateProfileRequest {
  /** Trimmed; 1 to 50 characters */
  displayName?: string
}
