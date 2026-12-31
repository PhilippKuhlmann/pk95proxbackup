package fake

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"time"

	"pk95proxbackup/internal/graph"
)

// What the simulated Microsoft 365 knows.
const (
	MSTenant  = "11111111-2222-3333-4444-555555555555"
	MSApp     = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" // made by hand
	MSSecret  = "secret-of-the-app"
	MSMade    = "99999999-8888-7777-6666-555555555555" // the one an administrator has made
	MSMailbox = "backup@example.org"
	MSPerson  = "person@example.org"
)

// Microsoft simulates the parts of Microsoft 365 the appliance uses: signing in, making an app
// and sending mails. The fields may be changed under Lock.
type Microsoft struct {
	sync.Mutex
	*httptest.Server
	Typed  bool              // the person has typed in the code
	After  time.Duration     // ... or does so this long after getting it (demo); 0 = only Typed
	Admin  bool              // the person may make apps
	Denied bool              // the app may not send
	Busy   int               // so many mails are refused, Microsoft is too busy
	Slow   int               // so often something just made is not known yet
	NoKey  bool              // giving a secret fails
	Long   string            // the long token that is valid
	Apps   map[string]string // app → its secret
	Rights []string
	Sent   []map[string]any
	Odd    []string // requests nobody expected

	began  time.Time
	tokens int
	valid  string
	known  bool // the made app has its entry in the company
}

type msg = map[string]any

// NewMicrosoft starts it; Client returns a client that knows no other Microsoft.
func NewMicrosoft() *Microsoft {
	s := &Microsoft{Admin: true, Long: "long-1", Apps: map[string]string{MSApp: MSSecret}}
	s.Server = httptest.NewServer(http.HandlerFunc(s.serve))
	return s
}

// Client returns a client for it.
func (s *Microsoft) Client() *graph.Client {
	c := graph.New()
	c.Login, c.API, c.Pause, c.Every = s.URL+"/login", s.URL+"/v1.0", time.Millisecond, 20*time.Millisecond
	return c
}

// Expire makes the short token worthless.
func (s *Microsoft) Expire() { s.Lock(); s.valid = ""; s.Unlock() }

func (s *Microsoft) say(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Microsoft) fail(w http.ResponseWriter, status int, code string) {
	s.say(w, status, msg{"error": msg{"code": code, "message": "no"}})
}

func (s *Microsoft) serve(w http.ResponseWriter, r *http.Request) {
	s.Lock()
	defer s.Unlock()
	if rest, ok := strings.CutPrefix(r.URL.Path, "/login/"); ok {
		tenant, what, _ := strings.Cut(rest, "/oauth2/v2.0/")
		s.login(w, r, tenant, what)
		return
	}
	if s.valid == "" || r.Header.Get("Authorization") != "Bearer "+s.valid {
		s.fail(w, http.StatusUnauthorized, "InvalidAuthenticationToken")
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/v1.0")
	switch {
	case strings.HasPrefix(path, "/applications"), strings.HasPrefix(path, "/servicePrincipals"):
		s.make(w, r, path)
	case path == "/me":
		s.say(w, http.StatusOK, msg{"mail": nil, "userPrincipalName": MSPerson})
	case r.Method == http.MethodPost && (path == "/me/sendMail" || path == "/users/"+MSMailbox+"/sendMail"):
		s.send(w, r)
	case strings.HasPrefix(path, "/users/"):
		s.fail(w, http.StatusNotFound, "ErrorInvalidUser")
	default:
		s.odd(w, r)
	}
}

func (s *Microsoft) odd(w http.ResponseWriter, r *http.Request) {
	s.Odd = append(s.Odd, r.Method+" "+r.URL.String())
	s.fail(w, http.StatusBadRequest, "BadRequest")
}

func (s *Microsoft) send(w http.ResponseWriter, r *http.Request) {
	switch {
	case s.Denied:
		s.fail(w, http.StatusForbidden, "ErrorAccessDenied")
		return
	case s.Busy > 0:
		s.Busy--
		s.fail(w, http.StatusServiceUnavailable, "serviceNotAvailable")
		return
	case r.ContentLength > 4_000_000:
		s.fail(w, http.StatusRequestEntityTooLarge, "RequestEntityTooLarge")
		return
	}
	v := msg{}
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		s.odd(w, r)
		return
	}
	s.Sent = append(s.Sent, v)
	w.WriteHeader(http.StatusAccepted)
}

func (s *Microsoft) token(out msg) msg {
	s.tokens++
	s.valid = fmt.Sprintf("short-%d", s.tokens)
	out["token_type"], out["expires_in"], out["access_token"] = "Bearer", 3600, s.valid
	return out
}

func (s *Microsoft) login(w http.ResponseWriter, r *http.Request, tenant, what string) {
	_ = r.ParseForm()
	f := r.PostForm
	admin := tenant == "organizations" && strings.HasPrefix(f.Get("client_id"), "14d82eec-")
	secret, app := s.Apps[f.Get("client_id")]
	switch {
	case !admin && tenant != MSTenant:
		s.say(w, http.StatusBadRequest, msg{"error": "invalid_request", "error_codes": []int{90002}})
		return
	case !admin && !app:
		s.say(w, http.StatusBadRequest, msg{"error": "unauthorized_client", "error_codes": []int{700016}})
		return
	}
	if what == "devicecode" {
		if long := strings.Contains(f.Get("scope"), "offline_access"); long == admin || strings.Contains(f.Get("scope"), "Mail.Read") {
			s.Odd = append(s.Odd, "asked for "+f.Get("scope")) // a long token of an administrator is the last thing we want
		}
		s.began = time.Now()
		s.say(w, http.StatusOK, msg{"device_code": "device", "user_code": "ABCD-EFGH", "verification_uri": "https://microsoft.com/devicelogin", "expires_in": 900, "interval": 5})
		return
	}
	switch f.Get("grant_type") {
	case "client_credentials":
		if secret == "" || f.Get("client_secret") != secret {
			s.say(w, http.StatusUnauthorized, msg{"error": "invalid_client", "error_codes": []int{7000215}})
			return
		}
		s.say(w, http.StatusOK, s.token(msg{}))
	case "refresh_token":
		if f.Get("refresh_token") != s.Long {
			s.say(w, http.StatusBadRequest, msg{"error": "invalid_grant", "error_codes": []int{70043}})
			return
		}
		s.Long += "+"
		s.say(w, http.StatusOK, s.token(msg{"refresh_token": s.Long}))
	default:
		if !s.Typed && (s.After == 0 || time.Since(s.began) < s.After) {
			s.say(w, http.StatusBadRequest, msg{"error": "authorization_pending", "error_codes": []int{70016}})
			return
		}
		if admin {
			id := base64.RawURLEncoding.EncodeToString([]byte(`{"tid":"` + MSTenant + `","preferred_username":"admin@example.org"}`))
			s.say(w, http.StatusOK, s.token(msg{"id_token": "x." + id + ".y"}))
			return
		}
		s.say(w, http.StatusOK, s.token(msg{"refresh_token": s.Long}))
	}
}

// make plays the part where an app is made.
func (s *Microsoft) make(w http.ResponseWriter, r *http.Request, path string) {
	in := msg{}
	_ = json.NewDecoder(r.Body).Decode(&in)
	if !s.Admin {
		s.fail(w, http.StatusForbidden, "Authorization_RequestDenied")
		return
	}
	later := func() bool {
		if s.Slow > 0 {
			s.Slow--
			s.fail(w, http.StatusNotFound, "Request_ResourceNotFound")
			return true
		}
		return false
	}
	_, exists := s.Apps[MSMade]
	switch r.Method + " " + path {
	case "GET /servicePrincipals(appId='00000003-0000-0000-c000-000000000000')":
		s.say(w, http.StatusOK, msg{"id": "graph", "appId": "x", "appRoles": []msg{{"id": "role-read", "value": "Mail.Read"}, {"id": "role-send", "value": "Mail.Send"}}})
	case "GET /applications(appId='" + MSMade + "')":
		if !exists {
			s.fail(w, http.StatusNotFound, "Request_ResourceNotFound")
			return
		}
		s.say(w, http.StatusOK, msg{"id": "object", "appId": MSMade})
	case "POST /applications":
		if in["signInAudience"] != "AzureADMyOrg" {
			s.Odd = append(s.Odd, "an app for everybody")
		}
		s.Apps[MSMade] = ""
		s.say(w, http.StatusCreated, msg{"id": "object", "appId": MSMade})
	case "GET /servicePrincipals(appId='" + MSMade + "')":
		if !s.known {
			s.fail(w, http.StatusNotFound, "Request_ResourceNotFound")
			return
		}
		s.say(w, http.StatusOK, msg{"id": "here", "appId": MSMade})
	case "POST /servicePrincipals":
		if !later() {
			s.known = true
			s.say(w, http.StatusCreated, msg{"id": "here", "appId": MSMade})
		}
	case "GET /servicePrincipals/here/appRoleAssignments":
		list := []msg{}
		for _, x := range s.Rights {
			list = append(list, msg{"appRoleId": x})
		}
		s.say(w, http.StatusOK, msg{"value": list})
	case "POST /servicePrincipals/graph/appRoleAssignedTo":
		if !later() {
			role, _ := in["appRoleId"].(string)
			if slices.Contains(s.Rights, role) {
				s.Odd = append(s.Odd, "a right given twice")
			}
			s.Rights = append(s.Rights, role)
			s.say(w, http.StatusCreated, msg{})
		}
	case "POST /applications/object/addPassword":
		if s.NoKey {
			s.fail(w, http.StatusInternalServerError, "InternalServerError")
			return
		}
		s.Apps[MSMade] += "made-secret"
		s.say(w, http.StatusOK, msg{"secretText": s.Apps[MSMade]})
	case "DELETE /applications/object":
		delete(s.Apps, MSMade)
		s.known, s.Rights = false, nil
		w.WriteHeader(http.StatusNoContent)
	default:
		s.odd(w, r)
	}
}
