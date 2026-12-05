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
        username nvarchar(32) NOT NULL UNIQUE,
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
COMMIT TRANSACTION;
GO
SELECT DB_NAME() AS [Database], name AS [Table]
FROM sys.tables
WHERE schema_id = SCHEMA_ID(N'dbo')
ORDER BY name;
