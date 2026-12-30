-- ============================================================
-- FinAgent AI — PostgreSQL / TimescaleDB Schema (10 Core Entities)
-- Matching Chapter 3.8 (Tables 3.24 - 3.34) of the Thesis
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name       VARCHAR(255) NOT NULL,
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    reset_token     VARCHAR(255),
    reset_expires   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incomes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source      VARCHAR(255) NOT NULL,
    amount      DOUBLE PRECISION NOT NULL CHECK (amount > 0),
    date        DATE NOT NULL,
    icon        VARCHAR(64) DEFAULT 'wallet',
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_incomes_user_date ON incomes(user_id, date DESC);

CREATE TABLE IF NOT EXISTS expenses (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category    VARCHAR(255) NOT NULL,
    amount      DOUBLE PRECISION NOT NULL CHECK (amount > 0),
    date        DATE NOT NULL,
    icon        VARCHAR(64) DEFAULT 'shopping-bag',
    note        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, date DESC);

CREATE TABLE IF NOT EXISTS watchlists (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS watchlist_items (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    watchlist_id UUID NOT NULL REFERENCES watchlists(id) ON DELETE CASCADE,
    symbol       VARCHAR(64) NOT NULL,
    asset_type   VARCHAR(32) NOT NULL DEFAULT 'stock',
    starred      BOOLEAN NOT NULL DEFAULT FALSE,
    added_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (watchlist_id, symbol)
);

CREATE TABLE IF NOT EXISTS assets (
    id          SERIAL PRIMARY KEY,
    symbol      VARCHAR(64) NOT NULL UNIQUE,
    exchange    VARCHAR(64),
    asset_type  VARCHAR(32) NOT NULL,
    name        VARCHAR(255) NOT NULL,
    currency    VARCHAR(16) NOT NULL DEFAULT 'USD',
    sector      VARCHAR(128),
    meta_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS price_ohlcv (
    asset_id    INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    ts          TIMESTAMPTZ NOT NULL,
    open        DOUBLE PRECISION NOT NULL,
    high        DOUBLE PRECISION NOT NULL,
    low         DOUBLE PRECISION NOT NULL,
    close       DOUBLE PRECISION NOT NULL,
    volume      DOUBLE PRECISION NOT NULL DEFAULT 0,
    PRIMARY KEY (asset_id, ts)
);

CREATE TABLE IF NOT EXISTS price_ticks (
    asset_id    INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    ts          TIMESTAMPTZ NOT NULL,
    price       DOUBLE PRECISION NOT NULL,
    volume      DOUBLE PRECISION NOT NULL DEFAULT 0,
    PRIMARY KEY (asset_id, ts)
);

CREATE TABLE IF NOT EXISTS conversations (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title                VARCHAR(255) NOT NULL DEFAULT 'Cuộc trò chuyện mới',
    agent_session_id     VARCHAR(128) NOT NULL,
    last_message_preview VARCHAR(255),
    message_count        INTEGER NOT NULL DEFAULT 0,
    status               VARCHAR(32) NOT NULL DEFAULT 'active',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role            VARCHAR(32) NOT NULL,
    content         TEXT NOT NULL,
    error           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS message_metadata (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id           UUID NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
    answered_subquestions JSONB NOT NULL DEFAULT '[]'::jsonb,
    tokens               INTEGER DEFAULT 0,
    model                VARCHAR(128),
    response_time        DOUBLE PRECISION DEFAULT 0,
    tools_used           JSONB NOT NULL DEFAULT '[]'::jsonb
);
