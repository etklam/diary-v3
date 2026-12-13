/**
 * A rejected current password is an operation error, not an expired session.
 * Both the web and native session layers must let the response through
 * unchanged instead of refreshing credentials and replaying the request.
 */
export async function isInvalidCredentialsResponse(response: Response): Promise<boolean> {
  try {
    const error: unknown = await response.clone().json()
    return (
      typeof error === 'object' &&
      error !== null &&
      'data' in error &&
      typeof error.data === 'object' &&
      error.data !== null &&
      'code' in error.data &&
      error.data.code === 'AUTH_LOGIN_INVALID_CREDENTIALS'
    )
  } catch {
    return false
  }
}
