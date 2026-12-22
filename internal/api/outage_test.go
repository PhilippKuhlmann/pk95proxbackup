package api_test

import (
	"time"

	"pk95proxbackup/internal/prox"
)

// A task whose server is gone is given up after a second in tests (two minutes in real use).
func init() { prox.TaskOutage = time.Second }
