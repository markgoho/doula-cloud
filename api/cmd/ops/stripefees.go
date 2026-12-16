package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	stripeReadKeyVar = "OPS_STRIPE_READ_KEY" // #nosec G101 -- an environment variable's name, not a credential

	stripeAPIBase        = "https://api.stripe.com"
	stripeFeesTimeout    = 20 * time.Second
	stripeFeesPageSize   = 100
	stripeFeesMaxPages   = 200
	stripeFeesBodyLimit  = 4 << 20
	stripeFeesCurrency   = "usd"
	stripeFeesTypeFilter = "stripe_fee"
)

var errStripeFeesPages = errors.New("stripe fees: more pages than a month holds")

// stripeFeeSource is what Stripe charged this platform in its own fees, in cents, in a window.
type stripeFeeSource interface {
	FeeCents(ctx context.Context, start, end time.Time) (int64, error)
}

type stripeFees struct {
	key    string
	base   string
	client *http.Client
}

// Without a key the Stripe line reads not connected.
func stripeFeeReader(getenv func(string) string) stripeFeeSource {
	key := strings.TrimSpace(getenv(stripeReadKeyVar))
	if key == "" {
		return nil
	}
	return stripeFees{key: key, base: stripeAPIBase, client: &http.Client{Timeout: stripeFeesTimeout}}
}

type balanceTransactions struct {
	Data []struct {
		ID       string `json:"id"`
		Amount   int64  `json:"amount"`
		Currency string `json:"currency"`
	} `json:"data"`
	HasMore bool `json:"has_more"`
}

// Fees are negative balance amounts; the answer is the cost as a positive number.
func (s stripeFees) FeeCents(ctx context.Context, start, end time.Time) (int64, error) {
	var total int64
	after := ""
	for range stripeFeesMaxPages {
		page, err := s.page(ctx, start, end, after)
		if err != nil {
			return 0, err
		}
		for _, tx := range page.Data {
			if tx.Currency != stripeFeesCurrency {
				return 0, fmt.Errorf("stripe fees: %s is in %q, not %s", tx.ID, tx.Currency, stripeFeesCurrency)
			}
			total -= tx.Amount
		}
		if !page.HasMore || len(page.Data) == 0 {
			return total, nil
		}
		after = page.Data[len(page.Data)-1].ID
	}
	return 0, errStripeFeesPages
}

func (s stripeFees) page(ctx context.Context, start, end time.Time, after string) (balanceTransactions, error) {
	var page balanceTransactions
	query := url.Values{
		"type":         {stripeFeesTypeFilter},
		"created[gte]": {strconv.FormatInt(start.Unix(), 10)},
		"created[lt]":  {strconv.FormatInt(end.Unix(), 10)},
		"limit":        {strconv.Itoa(stripeFeesPageSize)},
	}
	if after != "" {
		query.Set("starting_after", after)
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, s.base+"/v1/balance_transactions?"+query.Encode(), nil)
	if err != nil {
		// coverage:ignore reason: the method and URL are constants, so a request cannot fail to build
		return page, fmt.Errorf("stripe fees request: %w", err)
	}
	request.Header.Set("Authorization", "Bearer "+s.key)
	response, err := s.client.Do(request)
	if err != nil {
		return page, fmt.Errorf("stripe fees: %w", err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return page, fmt.Errorf("stripe fees: status %d", response.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(response.Body, stripeFeesBodyLimit))
	if err == nil {
		err = json.Unmarshal(raw, &page)
	}
	if err != nil {
		return page, fmt.Errorf("stripe fees answer: %w", err)
	}
	return page, nil
}
