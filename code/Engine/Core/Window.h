#pragma once
#include <string>

namespace CyberSkate
{
// Platform-neutral window description. The live OS window (X11 / Win32 / headless)
// is owned by Engine/Core/Renderer; Window keeps size/title for UI layout and tools.
class Window
{
  public:
    Window();
    bool Create(int width, int height, std::string title);
    void Close();
    bool ShouldClose();
    int Width() const { return width; }
    int Height() const { return height; }
    const std::string& Title() const { return title; }

  private:
    bool opened;
    int width;
    int height;
    std::string title;
};
} // namespace CyberSkate
