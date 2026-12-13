import type { InstitutionalSecurity } from '@diary/contracts/admin-institutional'

export type Filter = '' | 'UNRESOLVED' | 'AMBIGUOUS' | 'MANUAL_OVERRIDE'

export type SecurityChoice = Pick<InstitutionalSecurity, 'id' | 'issuer' | 'titleOfClass' | 'status' | 'identifiers'> &
  Partial<Pick<InstitutionalSecurity, 'sourceUrl'>>
