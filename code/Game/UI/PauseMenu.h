#pragma once

namespace CyberSkate
{
class PauseMenu
{
  public:
    PauseMenu();
    void Open();
    void Close();
    bool IsOpen() const;

  private:
    bool open;
};
} // namespace CyberSkate
