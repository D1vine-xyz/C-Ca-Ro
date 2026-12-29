USE [master];
GO
IF DB_ID(N'CaroOmni') IS NULL
    CREATE DATABASE [CaroOmni];
GO
USE [CaroOmni];
GO
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.users (
        id uniqueidentifier NOT NULL PRIMARY KEY,
        username nvarchar(32) COLLATE Latin1_General_100_CI_AS_SC NOT NULL CONSTRAINT UQ_users_username UNIQUE,
        tokenHash char(64) NOT NULL UNIQUE,
        isGuest bit NOT NULL DEFAULT 1,
        email nvarchar(254) NULL,
        passwordHash varchar(200) NULL,
        eloRating int NOT NULL DEFAULT 1200,
        wins int NOT NULL DEFAULT 0,
        losses int NOT NULL DEFAULT 0,
        draws int NOT NULL DEFAULT 0,
        createdAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_users_email ON dbo.users(email) WHERE email IS NOT NULL;
    CREATE INDEX IX_users_rating ON dbo.users(eloRating DESC, username);
END;

IF COL_LENGTH(N'dbo.users', N'avatar') IS NULL
    ALTER TABLE dbo.users ADD avatar varchar(max) NULL;

IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.users') AND name = N'username'
      AND collation_name <> N'Latin1_General_100_CI_AS_SC'
)
BEGIN
    -- SQL Server's older collations may compare different emoji as equal.
    IF EXISTS (
        SELECT 1 FROM dbo.users WITH (TABLOCKX, HOLDLOCK)
        GROUP BY username COLLATE Latin1_General_100_CI_AS_SC
        HAVING COUNT_BIG(*) > 1
    )
        THROW 50001, 'Existing usernames conflict under the new collation.', 1;

    DECLARE @usernameConstraint sysname;
    SELECT @usernameConstraint = constraints.name
    FROM sys.key_constraints AS constraints
    JOIN sys.index_columns AS keys
      ON keys.object_id = constraints.parent_object_id AND keys.index_id = constraints.unique_index_id
    JOIN sys.columns AS cols ON cols.object_id = keys.object_id AND cols.column_id = keys.column_id
    WHERE constraints.parent_object_id = OBJECT_ID(N'dbo.users') AND constraints.type = 'UQ'
      AND keys.key_ordinal = 1 AND cols.name = N'username'
      AND NOT EXISTS (
        SELECT 1 FROM sys.index_columns AS other_keys
        WHERE other_keys.object_id = keys.object_id AND other_keys.index_id = keys.index_id AND other_keys.key_ordinal > 1
      );
    IF @usernameConstraint IS NULL
        THROW 50002, 'The username uniqueness constraint could not be found.', 1;

    DECLARE @dropUsernameConstraint nvarchar(400) =
        N'ALTER TABLE dbo.users DROP CONSTRAINT ' + QUOTENAME(@usernameConstraint);
    EXEC sys.sp_executesql @dropUsernameConstraint;
    DROP INDEX IX_users_rating ON dbo.users;
    ALTER TABLE dbo.users ALTER COLUMN username nvarchar(32) COLLATE Latin1_General_100_CI_AS_SC NOT NULL;
    ALTER TABLE dbo.users ADD CONSTRAINT UQ_users_username UNIQUE (username);
    CREATE INDEX IX_users_rating ON dbo.users(eloRating DESC, username);
END;

IF OBJECT_ID(N'dbo.account_sessions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.account_sessions (
        tokenHash char(64) NOT NULL PRIMARY KEY,
        userId uniqueidentifier NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        expiresAt datetime2(3) NOT NULL
    );
    CREATE INDEX IX_sessions_user ON dbo.account_sessions(userId, expiresAt);
END;

IF OBJECT_ID(N'dbo.matches', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.matches (
        id uniqueidentifier NOT NULL PRIMARY KEY,
        roomCode varchar(6) NOT NULL,
        mode varchar(12) NOT NULL,
        ruleSet varchar(32) NOT NULL,
        boardSize int NOT NULL,
        firstPlayerId uniqueidentifier NOT NULL REFERENCES dbo.users(id),
        secondPlayerId uniqueidentifier NOT NULL REFERENCES dbo.users(id),
        winnerId uniqueidentifier NULL REFERENCES dbo.users(id),
        endReason varchar(24) NOT NULL,
        record nvarchar(max) NOT NULL CHECK (ISJSON(record) = 1),
        firstEloDelta int NOT NULL,
        secondEloDelta int NOT NULL,
        startedAt datetime2(3) NOT NULL,
        endedAt datetime2(3) NOT NULL
    );
    CREATE INDEX IX_matches_first ON dbo.matches(firstPlayerId, endedAt);
    CREATE INDEX IX_matches_second ON dbo.matches(secondPlayerId, endedAt);
END;

IF OBJECT_ID(N'dbo.account_recovery', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.account_recovery (
        userId uniqueidentifier NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        purpose varchar(12) NOT NULL CHECK (purpose IN ('backup','email')),
        codeHash char(64) NOT NULL,
        issuedAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        expiresAt datetime2(3) NULL,
        PRIMARY KEY (userId, purpose)
    );
END;

IF OBJECT_ID(N'dbo.friendships', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.friendships (
        id uniqueidentifier NOT NULL PRIMARY KEY DEFAULT NEWID(),
        userA uniqueidentifier NOT NULL REFERENCES dbo.users(id),
        userB uniqueidentifier NOT NULL REFERENCES dbo.users(id),
        requester uniqueidentifier NOT NULL,
        requestedAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        acceptedAt datetime2(3) NULL,
        CONSTRAINT CK_friends_pair CHECK (userA < userB AND requester IN (userA, userB)),
        CONSTRAINT UQ_friends_pair UNIQUE (userA, userB)
    );
    CREATE INDEX IX_friends_b ON dbo.friendships(userB, userA);
END;
IF COL_LENGTH(N'dbo.users',N'isAdmin') IS NULL
    ALTER TABLE dbo.users ADD isAdmin bit NOT NULL CONSTRAINT DF_users_isAdmin DEFAULT (0) WITH VALUES;
IF OBJECT_ID(N'dbo.admin_actions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.admin_actions (
        id bigint IDENTITY(1,1) PRIMARY KEY,
        actorId uniqueidentifier NOT NULL,
        targetId uniqueidentifier NOT NULL,
        actionName varchar(32) NOT NULL,
        affectedSessions int NOT NULL,
        createdAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;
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

IF OBJECT_ID(N'dbo.player_achievements', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.player_achievements (
        userId uniqueidentifier NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        achievement varchar(16) NOT NULL,
        unlockedAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        isTitle bit NOT NULL DEFAULT 0,
        isFrame bit NOT NULL DEFAULT 0,
        PRIMARY KEY (userId, achievement)
    );
END;

IF OBJECT_ID(N'dbo.solved_turn_duels', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.solved_turn_duels (
        userId uniqueidentifier NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        matchId uniqueidentifier NOT NULL REFERENCES dbo.matches(id) ON DELETE CASCADE,
        solvedAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        PRIMARY KEY (userId, matchId)
    );
END;

IF OBJECT_ID(N'dbo.match_reviews', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.match_reviews (
        userId uniqueidentifier NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        matchId uniqueidentifier NOT NULL REFERENCES dbo.matches(id) ON DELETE CASCADE,
        createdAt datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        PRIMARY KEY (userId, matchId)
    );
END;
COMMIT TRANSACTION;
GO
SELECT DB_NAME() AS [Database], name AS [Table]
FROM sys.tables
WHERE schema_id = SCHEMA_ID(N'dbo')
ORDER BY name;
