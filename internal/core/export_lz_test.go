package core

import "context"

// ResumeRestoreTestsForTest exposes resumeRestoreTests.
func (c *Core) ResumeRestoreTestsForTest(ctx context.Context) { c.resumeRestoreTests(ctx) }
