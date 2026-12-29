IF OBJECT_ID(N'dbo.daily_puzzles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.daily_puzzles (
        userId uniqueidentifier NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        puzzleDay date NOT NULL,
        [level] tinyint NOT NULL CHECK ([level] BETWEEN 1 AND 3),
        startedAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        attempts int NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        lastCell smallint NULL CHECK (lastCell BETWEEN 0 AND 224),
        solvedAt datetime2(3) NULL,
        elapsedMs int NULL CHECK (elapsedMs >= 0),
        PRIMARY KEY (userId, puzzleDay, [level])
    );
END;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.daily_puzzles') AND name = 'IX_daily_puzzles_ranking')
    CREATE INDEX IX_daily_puzzles_ranking ON dbo.daily_puzzles(puzzleDay, [level], attempts, elapsedMs, solvedAt);
