package core

import (
	"context"
	"os"
	"time"
)

// UnescapeWorkerIDForTest exposes unescapeWorkerID to the external tests.
var UnescapeWorkerIDForTest = unescapeWorkerID

// ReportBackupsForTest exposes reportBackups.
func (c *Core) ReportBackupsForTest(ctx context.Context, ov *Overview) { c.reportBackups(ctx, ov) }

// CopyRunForTest exposes copyRun.
var CopyRunForTest = copyRun

// SetExecForTest replaces the program start of the update guard.
func SetExecForTest(f func(string, []string, []string) error) func() {
	old := execProgram
	execProgram = f
	return func() { execProgram = old }
}

// CheckPlanForTest exposes checkPlan.
func (c *Core) CheckPlanForTest(r Rotation, st RotationState, now time.Time) { c.checkPlan(r, st, now) }

// CheckUnpluggedForTest exposes checkUnplugged.
func (c *Core) CheckUnpluggedForTest(ctx context.Context, r Rotation, st RotationState, now time.Time) {
	c.checkUnplugged(ctx, r, st, now)
}

// ResumeForTest exposes resumeRotations.
func (c *Core) ResumeForTest(ctx context.Context) { c.resumeRotations(ctx) }

// ScanForeignForTest exposes scanForeignDisks.
func (c *Core) ScanForeignForTest(ctx context.Context, now time.Time) { c.scanForeignDisks(ctx, now) }

func (c *Core) CheckFailedForTest(ctx context.Context, ov *Overview) { c.checkFailedTasks(ctx, ov) }

// SetUpgradingForTest pretends a system update of a Backup Server runs (BusyWork).
func (c *Core) SetUpgradingForTest(id string, on bool) {
	if on {
		c.upgrades.following.Store(id, true)
	} else {
		c.upgrades.following.Delete(id)
	}
}

// ScheduleHostBackupsForTest exposes scheduleHostBackups.
func (c *Core) ScheduleHostBackupsForTest(now time.Time) { c.scheduleHostBackups(now) }

// ScheduleLinuxBackupsForTest exposes scheduleLinuxBackups.
func (c *Core) ScheduleLinuxBackupsForTest(now time.Time) { c.scheduleLinuxBackups(now) }

// HostBackupScriptForTest exposes hostBackupScript.
var HostBackupScriptForTest = hostBackupScript

// HostCheckScriptForTest exposes hostCheckScript.
var HostCheckScriptForTest = hostCheckScript

// ScheduleHandbookForTest exposes scheduleHandbook.
func (c *Core) ScheduleHandbookForTest(now time.Time) { c.scheduleHandbook(now) }

// FreeDiskForTest exposes freeDisk.
var FreeDiskForTest = freeDisk

// SpaceScriptForTest and ParseSpaceForTest expose the space measurement.
var (
	SpaceScriptForTest = spaceScript
	ParseSpaceForTest  = parseSpace
	Growth30ForTest    = func(days []string, shares []int64) (int64, int) {
		var pts []spacePoint
		for i := range days {
			pts = append(pts, spacePoint{Day: days[i], Share: shares[i]})
		}
		return growth30(pts)
	}
)

// ScheduleSpaceForTest exposes scheduleSpace.
func (c *Core) ScheduleSpaceForTest(ctx context.Context, now time.Time) { c.scheduleSpace(ctx, now) }

// RecordMediaForTest exposes recordMedia.
var RecordMediaForTest = recordMedia

// FollowRestartsForTest and CheckForTest expose the planned restarts and the reachability check.
func (c *Core) FollowRestartsForTest(ov *Overview, now time.Time) { c.followRestarts(ov, now) }
func (c *Core) CheckForTest(ctx context.Context, prev, cur *Overview, now time.Time) {
	c.check(ctx, prev, cur, now)
}
func (c *Core) PlannedRestartsForTest() map[string]PlannedRestart { return c.plannedRestarts() }

// RecordJobRunsForTest exposes recordJobRuns; MatchBackupJobForTest matchBackupJob.
func (c *Core) RecordJobRunsForTest(ctx context.Context, ov *Overview, now time.Time) {
	c.recordJobRuns(ctx, ov, now)
}

var MatchBackupJobForTest = matchBackupJob

// ScheduleDirectForTest exposes scheduleDirect.
func (c *Core) ScheduleDirectForTest(ctx context.Context, ov *Overview, now time.Time) {
	c.scheduleDirect(ctx, ov, now)
}

// ScheduleRotationsForTest exposes scheduleRotations.
func (c *Core) ScheduleRotationsForTest(ctx context.Context, states []RotationState, now time.Time) {
	c.scheduleRotations(ctx, states, now)
}

// CheckSpaceForTest exposes checkRotationSpace.
func (c *Core) CheckSpaceForTest(ctx context.Context, r Rotation, st RotationState, now time.Time) {
	c.checkRotationSpace(ctx, r, st, now)
}

// CheckMaintenanceForTest exposes checkMaintenance.
func (c *Core) CheckMaintenanceForTest(ctx context.Context, now time.Time) {
	c.checkMaintenance(ctx, now)
}

// ScheduleMaintPlansForTest exposes scheduleMaintPlans.
func (c *Core) ScheduleMaintPlansForTest(ctx context.Context, now time.Time) {
	c.scheduleMaintPlans(ctx, now)
}

// TryBusyForTest and DoneBusyForTest mark a disk as being worked on.
func (c *Core) TryBusyForTest(key string) bool { return c.tryBusy(key) }
func (c *Core) DoneBusyForTest(key string)     { c.doneBusy(key) }

// SyncParamsForTest exposes syncParams.
func (c *Core) SyncParamsForTest(r Rotation, d RotDisk) map[string]any {
	return c.syncParams(r, d, "")
}

// StartedJobForTest exposes startedJob.
func (c *Core) StartedJobForTest(upid string) string { return c.startedJob(upid) }

// RTOEstimatesForTest exposes rtoEstimates.
func (c *Core) RTOEstimatesForTest(g []GuestCoverage, plans []RestoreTestPlan, runs []RestoreTestRun, now time.Time) {
	c.rtoEstimates(g, plans, runs, now)
}

// CheckRTOForTest exposes checkRTO.
func (c *Core) CheckRTOForTest(g []GuestCoverage, now time.Time) { c.checkRTO(g, now) }

// RTOTextForTest exposes rtoText.
var RTOTextForTest = rtoText

// SetDRTimingForTest shortens how long a disaster recovery waits for started guests.
func SetDRTimingForTest(boot, poll time.Duration) func() {
	ob, op := DRBootWait, drPoll
	DRBootWait, drPoll = boot, poll
	return func() { DRBootWait, drPoll = ob, op }
}

// MoveMonthlyRecipientsForTest moves the recipients of older monthly report settings.
func (c *Core) MoveMonthlyRecipientsForTest() error { return c.moveMonthlyRecipients() }

// ScheduleContentScanForTest exposes scheduleContentScan; WaitContentScanForTest waits until a
// running scan has finished.
func (c *Core) ScheduleContentScanForTest(now time.Time) { c.scheduleContentScan(now) }
func WaitContentScanForTest()                            { contentMu.Lock(); contentMu.Unlock() }

// ContentScanEvery is the interval of the datastore scan.
const ContentScanEvery = contentScanEvery

// SealedConfigV1ForTest builds the configuration archive of c and seals it in the format of
// versions up to 1.81 (only the magic authenticated), with the manifest it carries.
func (c *Core) SealedConfigV1ForTest() ([]byte, ConfigManifest, error) {
	s := c.selfBackupSettings()
	plain, man, err := c.buildConfigArchive()
	if err != nil {
		return nil, man, err
	}
	b, err := sealConfigV1(s.Key, s.Salt, plain)
	return b, man, err
}

// SetRestoreRename replaces the rename of ApplyStagedRestore (nil: the real one).
func SetRestoreRename(fn func(string, string) error) {
	if fn == nil {
		fn = os.Rename
	}
	restoreRename = fn
}
