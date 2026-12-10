# Local rollback

Historical RC1 record. Paths below describe that checkpoint. For the current layout and archive locations, see [the RC2 cleanup report](CLEANUP_RC2.md).

The pre-change full archive and SHA256SUMS.txt are in the private sibling backup folder identified in DEVELOPMENT_STATUS.md. Stop local development processes. Compare files with validation-evidence/source-comparison.json. Extract only the needed pre-change paths into a temporary inspection folder, verify each against its recorded SHA-256, then restore reviewed paths into the official project. Preserve work made since the backup. New files need individual review before removal. The clean source ZIP excludes credentials and cannot restore them. Database rollback requires a separate authorized database snapshot.
