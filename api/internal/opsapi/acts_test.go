package opsapi_test

import (
	"encoding/json/v2"
	"reflect"
	"testing"

	"doula-cloud/api/internal/opsapi"
)

func TestDecodeDetails_ReadsEachActBackAsTheTypeItWrites(t *testing.T) {
	actions := map[opsapi.LogAction]bool{}
	for _, written := range opsapi.ActVariants() {
		if actions[written.Action()] {
			t.Errorf("%s has two details types", written.Action())
		}
		actions[written.Action()] = true
		raw, err := json.Marshal(written)
		if err != nil {
			t.Fatal(err)
		}
		read, err := opsapi.DecodeDetails(written.Action(), raw)
		if err != nil {
			t.Fatalf("%s: %v", written.Action(), err)
		}
		if reflect.TypeOf(read) != reflect.TypeOf(written) {
			t.Errorf("%s read back as %T, want %T", written.Action(), read, written)
		}
		if again, _ := json.Marshal(read); string(again) != string(raw) {
			t.Errorf("%s read back as %s, want %s", written.Action(), again, raw)
		}
	}
	if len(actions) != 26 {
		t.Errorf("%d acts have a details type, want the 26 operator_acts admits", len(actions))
	}
}

func TestDecodeDetails_RefusesWhatNoActWrites(t *testing.T) {
	if _, err := opsapi.DecodeDetails("newer_act", []byte(`{}`)); err == nil {
		t.Error("an action no act writes was read")
	}
	if _, err := opsapi.DecodeDetails(opsapi.ActRefund, []byte(`{"credits": "two"}`)); err == nil {
		t.Error("details of the wrong shape were read")
	}
}
