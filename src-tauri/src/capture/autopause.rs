#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReplayPauseReason {
    None,
    Desktop,
    Launcher,
    Media,
    NoActiveGame,
    UacPrompt,
}

pub fn should_pause(
    game_only: bool,
    foreground_is_game: bool,
    foreground_is_launcher: bool,
    foreground_is_media: bool,
) -> ReplayPauseReason {
    if foreground_is_launcher {
        ReplayPauseReason::Launcher
    } else if foreground_is_media {
        ReplayPauseReason::Media
    } else if game_only && !foreground_is_game {
        ReplayPauseReason::NoActiveGame
    } else {
        ReplayPauseReason::None
    }
}
