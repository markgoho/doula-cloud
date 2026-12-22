# 00275_clearinghouse_records_one_practice.sql

DoulaCloud has not launched, so the deployed tables hold only what a standing test Practice wrote. The reasons below hold for those rows too.

## ADD CONSTRAINT ... UNIQUE / PRIMARY KEY / EXCLUDE

```sql
ALTER TABLE clearinghouse_providers ADD CONSTRAINT clearinghouse_providers_provider_id_key UNIQUE (provider_id)
```

`practice_id` is the table's primary key, so a duplicate `provider_id` needs two Practices with one provider record. Stedi makes each id and refuses to register an NPI and tax id twice, and until this migration's own code a Practice could only get an id by registering it or from an enrollment no other Practice's row held (#3492).

## CREATE UNIQUE INDEX

```sql
CREATE UNIQUE INDEX payer_enrollments_enrollment_id ON payer_enrollments (enrollment_id) WHERE enrollment_id IS NOT NULL
```

Each `enrollment_id` is made by Stedi for one Create Enrollment call, and each call's id was written to one row. The one other way an id reached a row, #3492's search for an earlier request, skipped any id a row in any Practice already held.
