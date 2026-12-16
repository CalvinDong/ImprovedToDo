/** The signed-in user's own account details. */
export interface ProfileDto {
  displayName: string
  email: string
  /** When the account was made; null for accounts made before this was recorded */
  createdAtUtc?: string | null
}
