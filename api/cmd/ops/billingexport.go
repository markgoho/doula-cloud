package main

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	bigquery "google.golang.org/api/bigquery/v2"
	"google.golang.org/api/option"
)

const (
	billingExportTableVar    = "OPS_BILLING_EXPORT_TABLE"
	billingExportLocationVar = "OPS_BILLING_EXPORT_LOCATION"

	defaultBillingExportLocation = "us-central1"
	billingExportTimeout         = 20 * time.Second

	// The export names the project by id and by number; either one is this project's.
	billingProjectID     = "doula-cloud"
	billingProjectNumber = "850855848778"
)

var errNoBillingRows = errors.New("the billing export has no rows for the month")

// A table name is interpolated into the query, so it is held to a project.dataset.table shape, with * only in the table.
var billingTableName = regexp.MustCompile(`^[A-Za-z0-9_-]+\.[A-Za-z0-9_]+\.[A-Za-z0-9_*]+$`)

// spendSource is what the project cost, in cents, in a window.
type spendSource interface {
	SpendCents(ctx context.Context, start, end time.Time) (int64, error)
}

type bigQuerySpend struct {
	jobProject string
	table      string
	location   string
	options    []option.ClientOption
}

var errBillingExportUnset = errors.New(billingExportTableVar + " is unset")

// Without a source the GCP line reads not connected: the table is unset, or not well formed.
func billingSpend(getenv func(string) string, options ...option.ClientOption) (spendSource, error) {
	table := strings.TrimSpace(getenv(billingExportTableVar))
	if table == "" {
		return nil, errBillingExportUnset
	}
	project := strings.TrimSpace(getenv(projectVar))
	if project == "" || !billingTableName.MatchString(table) {
		return nil, fmt.Errorf("%s must be project.dataset.table and %s must be set", billingExportTableVar, projectVar)
	}
	location := strings.TrimSpace(getenv(billingExportLocationVar))
	if location == "" {
		location = defaultBillingExportLocation
	}
	return bigQuerySpend{jobProject: project, table: table, location: location, options: options}, nil
}

// The month's cost plus its credits, which are negative amounts, in cents.
func (b bigQuerySpend) query() string {
	return "SELECT CAST(ROUND(100 * (SUM(cost) + SUM(IFNULL((SELECT SUM(c.amount) FROM UNNEST(credits) AS c), 0)))) AS INT64)\n" +
		"FROM `" + b.table + "`\n" +
		"WHERE (project.id = '" + billingProjectID + "' OR project.number = '" + billingProjectNumber + "')\n" +
		"  AND usage_start_time >= @start AND usage_start_time < @end"
}

func (b bigQuerySpend) SpendCents(ctx context.Context, start, end time.Time) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, billingExportTimeout)
	defer cancel()
	service, err := bigquery.NewService(ctx, b.options...)
	if err != nil {
		return 0, fmt.Errorf("billing export client: %w", err)
	}
	useStandardSQL := false
	timestamp := func(name string, at time.Time) *bigquery.QueryParameter {
		return &bigquery.QueryParameter{
			Name:           name,
			ParameterType:  &bigquery.QueryParameterType{Type: "TIMESTAMP"},
			ParameterValue: &bigquery.QueryParameterValue{Value: at.UTC().Format(time.RFC3339)},
		}
	}
	response, err := service.Jobs.Query(b.jobProject, &bigquery.QueryRequest{
		Query:           b.query(),
		UseLegacySql:    &useStandardSQL,
		ParameterMode:   "NAMED",
		QueryParameters: []*bigquery.QueryParameter{timestamp("start", start), timestamp("end", end)},
		Location:        b.location,
		TimeoutMs:       billingExportTimeout.Milliseconds(),
	}).Context(ctx).Do()
	if err != nil {
		return 0, fmt.Errorf("billing export query: %w", err)
	}
	if !response.JobComplete {
		return 0, errors.New("billing export query did not finish in time")
	}
	return centsOf(response)
}

func centsOf(response *bigquery.QueryResponse) (int64, error) {
	if len(response.Rows) != 1 || len(response.Rows[0].F) != 1 || response.Rows[0].F[0].V == nil {
		return 0, errNoBillingRows
	}
	cents, err := strconv.ParseInt(fmt.Sprint(response.Rows[0].F[0].V), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("billing export answer: %w", err)
	}
	return cents, nil
}
