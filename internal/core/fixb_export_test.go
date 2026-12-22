package core

// SetAnomalyMergeHookForTest runs f when a scan is about to merge what it read.
func SetAnomalyMergeHookForTest(f func()) func() {
	old := anomalyMergeHook
	anomalyMergeHook = f
	return func() { anomalyMergeHook = old }
}

// EndInterruptedDRForTest exposes endInterruptedDR.
func (c *Core) EndInterruptedDRForTest() { c.endInterruptedDR() }
