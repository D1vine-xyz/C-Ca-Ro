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
