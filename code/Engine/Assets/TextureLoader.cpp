#include "TextureLoader.h"
#include "AssetPaths.h"
#include <cstdint>
#include <fstream>
#include <vector>

namespace CyberSkate
{
bool TextureLoader::LoadTexture(std::string path)
{
    width = height = 0;
    format.clear();
    resolved = ResolveAssetPath(path);
    if (resolved.empty())
        return false;
    std::ifstream file(resolved, std::ios::binary);
    if (!file)
        return false;
    std::vector<unsigned char> h(32, 0);
    file.read(reinterpret_cast<char*>(h.data()), (std::streamsize)h.size());
    if (file.gcount() < 12)
        return false;
    auto be32 = [&](int o) { return (int)((h[o] << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]); };
    if (h[0] == 0x89 && h[1] == 'P' && h[2] == 'N' && h[3] == 'G')
    {
        format = "png";
        width = be32(16);
        height = be32(20);
        return width > 0 && height > 0;
    }
    if (h[0] == 0xFF && h[1] == 0xD8)
    {
        format = "jpeg";
        return true;
    }
    if (h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F' && h[8] == 'W' && h[9] == 'E')
    {
        format = "webp";
        if (h[12] == 'V' && h[13] == 'P' && h[14] == '8' && h[15] == ' ')
        {
            width = (h[26] | (h[27] << 8)) & 0x3FFF;
            height = (h[28] | (h[29] << 8)) & 0x3FFF;
        }
        else if (h[15] == 'L')
        {
            std::uint32_t b = h[21] | (h[22] << 8) | (h[23] << 16) | ((std::uint32_t)h[24] << 24);
            width = (int)(b & 0x3FFF) + 1;
            height = (int)((b >> 14) & 0x3FFF) + 1;
        }
        else if (h[15] == 'X')
        {
            width = 1 + (h[24] | (h[25] << 8) | (h[26] << 16));
            height = 1 + (h[27] | (h[28] << 8) | (h[29] << 16));
        }
        return true;
    }
    return false;
}
} // namespace CyberSkate
