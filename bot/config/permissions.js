import { PERMISSION_LEVELS } from '../../shared/constants/index.js';

export function getPermissionsConfig() {
  return {
    commandExecutionDefault: PERMISSION_LEVELS.MEMBER,
    erlcRunMinLevel: PERMISSION_LEVELS.HIGH_RANK,
    erlcAnnounceMinLevel: PERMISSION_LEVELS.STAFF,
    erlcViewMinLevel: PERMISSION_LEVELS.TRIAL_STAFF,
    watchdogReviewMinLevel: PERMISSION_LEVELS.STAFF,
    applicationReviewMinLevel: PERMISSION_LEVELS.REVIEWER,
    infractionIssueMinLevel: PERMISSION_LEVELS.HIGH_RANK,
    promotionIssueMinLevel: PERMISSION_LEVELS.MANAGEMENT,
    economyAdminMinLevel: PERMISSION_LEVELS.MANAGEMENT,
    directiveMinLevel: PERMISSION_LEVELS.DIRECTIVE,
  };
}
