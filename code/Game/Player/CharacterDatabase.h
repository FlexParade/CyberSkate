#pragma once
#include "CharacterData.h"
#include <vector>

namespace CyberSkate
{
class CharacterDatabase
{
  public:
    CharacterDatabase();
    void LoadCharacters();
    CharacterData GetCharacter(std::string id); // case-insensitive ("CHROM" == "chrom")
    int Count() const;                          // 12 (incl. Zeno #12)
    const std::vector<CharacterData>& All() const;
    bool Unlock(const std::string& id);

  private:
    std::vector<CharacterData> characters;
};
} // namespace CyberSkate
