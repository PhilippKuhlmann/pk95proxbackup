package prox

import (
	"encoding/json"
	"testing"
)

func TestPruneSpecUnmarshal(t *testing.T) {
	cases := map[string]string{
		`"keep-last=3,keep-daily=7"`:                       "keep-last=3,keep-daily=7",
		`{"keep-daily":7,"keep-last":3}`:                   "keep-last=3,keep-daily=7",
		`{"keep-weekly":"4","keep-all":0,"keep-yearly":1}`: "keep-all=0,keep-weekly=4,keep-yearly=1",
		`{"keep-all":1}`:                                   "keep-all=1",
		`{"keep-last":2,"keep-future":5}`:                  "keep-last=2,keep-future=5",
		`{}`:                                               "",
		`null`:                                             "",
	}
	for in, want := range cases {
		var job struct {
			Prune PruneSpec `json:"prune-backups"`
		}
		if err := json.Unmarshal([]byte(`{"prune-backups":`+in+`}`), &job); err != nil {
			t.Fatalf("%s: %v", in, err)
		}
		if string(job.Prune) != want {
			t.Errorf("%s: got %q, want %q", in, job.Prune, want)
		}
	}
	var bad struct {
		Prune PruneSpec `json:"prune-backups"`
	}
	if err := json.Unmarshal([]byte(`{"prune-backups":[1]}`), &bad); err == nil {
		t.Error("array accepted")
	}
}
