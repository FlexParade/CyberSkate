#pragma once
#include <string>

namespace CyberSkate
{
// Validates a texture file and reads its dimensions from the header.
// Supported: PNG, JPEG (presence only), WebP (VP8/VP8L/VP8X). GPU upload is the
// renderer backend's job; the software X11/GDI/headless backends do not sample textures.
class TextureLoader
{
  public:
    bool LoadTexture(std::string path);
    int Width() const { return width; }
    int Height() const { return height; }
    const std::string& ResolvedPath() const { return resolved; }
    const std::string& Format() const { return format; }

  private:
    int width = 0;
    int height = 0;
    std::string resolved;
    std::string format;
};
} // namespace CyberSkate
