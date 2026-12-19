#include "CharacterDatabase.h"
#include "CharacterRoster.h"
#include <cctype>

namespace CyberSkate
{
namespace
{
std::string Upper(std::string s)
{
    for (char& c : s)
        c = (char)std::toupper((unsigned char)c);
    return s;
}

// Rider stats per CHARACTER_ROSTER_SPECS archetype (power, technique, graffiti, health, stamina,
// speed, acceleration, jumpHeight, airControl). Chrom keeps his original v1 numbers.
CharacterStats StatsFor(const std::string& id)
{
    if (id == "chrom") return {70, 95, 90, 80, 85, 90, 88, 92, 98};
    if (id == "talia") return {78, 84, 80, 82, 88, 88, 86, 82, 84};
    if (id == "inferno") return {92, 78, 76, 88, 80, 86, 84, 80, 78};
    if (id == "witch") return {64, 90, 92, 72, 84, 80, 82, 90, 94};
    if (id == "blaze") return {94, 76, 78, 92, 82, 82, 80, 76, 74};
    if (id == "volt") return {72, 86, 82, 78, 86, 94, 92, 84, 86};
    if (id == "kira") return {70, 92, 88, 76, 84, 86, 88, 88, 90};
    if (id == "luna") return {60, 88, 94, 70, 90, 84, 90, 92, 92};
    if (id == "vex") return {74, 90, 84, 76, 82, 92, 86, 86, 90};
    if (id == "razor") return {88, 82, 80, 86, 80, 84, 82, 80, 80};
    if (id == "jinx") return {62, 90, 96, 70, 88, 88, 92, 90, 90};
    if (id == "zeno") return {96, 84, 86, 94, 90, 86, 84, 86, 82};
    return {70, 80, 80, 80, 80, 80, 80, 80, 80};
}
} // namespace

CharacterDatabase::CharacterDatabase() {}

void CharacterDatabase::LoadCharacters()
{
    characters.clear();
    for (const CharacterConcept& c : kRoster)
    {
        CharacterData d;
        d.id = Upper(c.id); // legacy ids are upper-case ("CHROM")
        d.name = c.name;
        d.nickname = c.nickname;
        d.stats = StatsFor(c.id);
        d.unlocked = std::string(c.id) == "chrom" || std::string(c.id) == "zeno";
        d.mesh = c.mesh;
        d.tag = c.tag;
        d.colorPrimary = c.colorPrimary;
        d.colorSecondary = c.colorSecondary;
        d.gear.assign(c.gear, c.gear + c.gearCount);
        d.archetype = c.archetype;
        characters.push_back(d);
    }
}

CharacterData CharacterDatabase::GetCharacter(std::string id)
{
    std::string key = Upper(id);
    for (auto& character : characters)
    {
        if (character.id == key)
            return character;
    }
    CharacterData missing;
    missing.id = "";
    missing.name = "";
    missing.nickname = "";
    missing.unlocked = false;
    missing.stats = {0, 0, 0, 0, 0, 0, 0, 0, 0};
    return missing;
}

int CharacterDatabase::Count() const
{
    return (int)characters.size();
}

const std::vector<CharacterData>& CharacterDatabase::All() const
{
    return characters;
}

bool CharacterDatabase::Unlock(const std::string& id)
{
    std::string key = Upper(id);
    for (auto& character : characters)
        if (character.id == key)
        {
            character.unlocked = true;
            return true;
        }
    return false;
}
} // namespace CyberSkate
