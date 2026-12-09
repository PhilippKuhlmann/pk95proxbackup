package core

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

func TestParseServices(t *testing.T) {
	m, err := ParseServices("100: 443, 3306\n# Kommentar\n\n110:53 80;80\n")
	if err != nil || fmt.Sprint(m["100"]) != "[443 3306]" || fmt.Sprint(m["110"]) != "[53 80]" {
		t.Fatalf("%v %v", m, err)
	}
	for _, bad := range []string{"100 443", "100: 70000", "100:", "abc: 80"} {
		if _, err := ParseServices(bad); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestListeningPorts(t *testing.T) {
	proc := `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 00000000:0016 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1 1
   1: 0100007F:0CEA 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 2 1
   2: 0100007F:9C40 0100007F:0016 01 00000000:00000000 00:00000000 00000000     0        0 3 1
   0: 00000000000000000000000000000000:01BB 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000 0 0 4 1`
	got := listeningProc(proc)
	if !got[22] || !got[3306] || !got[443] || got[40000] || len(got) != 3 {
		t.Fatalf("proc: %v", got)
	}
	netstat := "\r\nAktive Verbindungen\r\n\r\n  Proto  Lokale Adresse         Remoteadresse          Status\r\n" +
		"  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING\r\n" +
		"  TCP    [::]:3389              [::]:0                 LISTENING\r\n" +
		"  TCP    10.0.0.5:49152         10.0.0.9:443           ESTABLISHED\r\n" +
		"  UDP    0.0.0.0:53             *:*                    \r\n"
	got = listeningNetstat(netstat)
	if !got[135] || !got[3389] || got[49152] || got[53] || len(got) != 2 {
		t.Fatalf("netstat: %v", got)
	}
	// German Windows, code page 850: "ABHÖREN", "HERGESTELLT"
	got = listeningNetstat("  TCP    0.0.0.0:53             0.0.0.0:0              ABH\x99REN\r\n" +
		"  TCP    [::1]:53               [::]:0                 ABH\u00d6REN\r\n" +
		"  TCP    127.0.0.1:389          127.0.0.1:50000        HERGESTELLT\r\n")
	if !got[53] || len(got) != 1 {
		t.Fatalf("netstat (German): %v", got)
	}
	if got := fmt.Sprint(openPorts(map[int]bool{445: true, 49664: true, 53: true})); got != "[53 445]" {
		t.Fatal(got)
	}
	if s := portsText([]int{3306}, false); s != "Port 3306 lauscht nicht" {
		t.Fatal(s)
	}
	if s := portsText([]int{53, 389}, true); s != "Dienste antworten (Ports 53, 389)" {
		t.Fatal(s)
	}
}

// The check waits for a late service, survives a failed look and stops at once when there is
// no way into the guest.
func TestWaitServices(t *testing.T) {
	ms := time.Millisecond
	run := func(limit time.Duration, look func(n int) (map[int]bool, error)) (serviceCheck, int, []string) {
		n := 0
		var phases []string
		r := waitServices(t.Context(), []int{53, 389}, limit, ms, func(context.Context) (map[int]bool, error) { n++; return look(n) },
			func(m []int) { phases = append(phases, portList(m)) })
		return r, n, phases
	}
	r, n, phases := run(time.Minute, func(n int) (map[int]bool, error) {
		switch n {
		case 1, 3:
			return nil, errors.New("timeout")
		case 2:
			return map[int]bool{389: true}, nil
		}
		return map[int]bool{389: true, 53: true}, nil
	})
	if r.err != nil || len(r.missing) != 0 || n != 4 || fmt.Sprint(phases) != "[Port 53]" {
		t.Errorf("late service: %+v after %d looks, %v", r, n, phases)
	}
	r, _, _ = run(20*ms, func(int) (map[int]bool, error) { return map[int]bool{389: true}, nil })
	if r.err != nil || fmt.Sprint(r.missing) != "[53]" || r.waited < 20*ms {
		t.Errorf("missing service: %+v", r)
	}
	r, _, _ = run(20*ms, func(n int) (map[int]bool, error) {
		if n == 1 {
			return map[int]bool{389: true}, nil
		}
		return nil, errors.New("timeout")
	})
	if r.err != nil || fmt.Sprint(r.missing) != "[53]" {
		t.Errorf("failing after a first look: %+v", r)
	}
	for _, e := range []error{errNoAgent, errNoNodeShell} {
		if r, n, _ := run(time.Minute, func(int) (map[int]bool, error) { return nil, e }); !errors.Is(r.err, e) || n != 1 {
			t.Errorf("%v: %+v after %d looks", e, r, n)
		}
	}
}
