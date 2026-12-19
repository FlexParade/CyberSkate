#pragma once

namespace CyberSkate
{
class MainMenu
{
  public:
    MainMenu();
    void Show();
    void Hide();
    void StartGame();
    void OpenSettings();
    void QuitGame();
    bool IsVisible() const;
    bool IsStartRequested() const;
    bool IsSettingsOpen() const;
    bool IsQuitRequested() const;

  private:
    bool visible;
    bool startRequested;
    bool settingsOpen;
    bool quitRequested;
};
} // namespace CyberSkate
