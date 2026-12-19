#pragma once
#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace CyberSkate
{
struct ModelVertex
{
    float px = 0.0f;
    float py = 0.0f;
    float pz = 0.0f;
    float nx = 0.0f;
    float ny = 1.0f;
    float nz = 0.0f;
    float r = 1.0f;
    float g = 1.0f;
    float b = 1.0f;
    float a = 1.0f;
};

// Per-vertex skin influences (glTF JOINTS_0 / WEIGHTS_0). joints[] index into ModelSkin::joints
// (skin-local joint slots, as in glTF), weights[] are normalized to sum 1.
struct ModelSkinVertex
{
    std::uint16_t joints[4] = {0, 0, 0, 0};
    float weights[4] = {1.0f, 0.0f, 0.0f, 0.0f};
};

struct ModelPart
{
    std::string name;
    std::vector<ModelVertex> vertices;
    std::vector<std::uint32_t> indices;
    // Skinned primitives only: one entry per vertex (parallel to vertices), plus the skin used.
    // Empty / -1 for rigid meshes (backward compatible).
    std::vector<ModelSkinVertex> skinning;
    int skin = -1;
};

struct ModelNode
{
    std::string name;
    int parent = -1;
    int part = -1;
    float translation[3] = {0.0f, 0.0f, 0.0f};
    float rotation[4] = {0.0f, 0.0f, 0.0f, 1.0f};
    float scale[3] = {1.0f, 1.0f, 1.0f};
    // Rest-pose world matrix (column-major, glTF layout).
    float world[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
    int skin = -1;           // glTF node.skin
    int canonicalBone = -1;  // Rig::kBones index (rigging-motion/rigs/CanonicalSkeleton.h) or -1
    bool joint = false;      // referenced by any skins[].joints
};

struct ModelSkin
{
    std::string name;
    int skeleton = -1;                            // skeleton root node, or -1
    std::vector<int> joints;                      // node indices, skin-local joint order
    std::vector<int> jointParents;                // nearest ancestor that is also a joint (skin-local), or -1
    std::vector<int> canonicalBones;              // Rig::kBones index per joint, or -1 (hair/cloth/gear)
    std::vector<std::array<float, 16>> inverseBind; // one column-major MAT4 per joint (identity if absent)
};

struct ModelSocket
{
    std::string name;
    int node = -1;            // socket node index, or -1 when synthesized from CanonicalSkeleton.h
    int parentNode = -1;      // node the socket hangs from (a joint for character rigs)
    int canonicalSocket = -1; // Rig::kSockets index, or -1 for non-canonical socket_* nodes
    bool mandatory = false;   // one of the 14 v1.3.1 mandatory sockets
    bool synthesized = false; // added from CanonicalSkeleton.h because the GLB had no node for it
    float translation[3] = {0.0f, 0.0f, 0.0f}; // local to parentNode
    float rotation[4] = {0.0f, 0.0f, 0.0f, 1.0f};
    float world[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}; // rest-pose world
};

struct ModelMesh
{
    std::string path;
    std::vector<ModelNode> nodes;
    std::vector<ModelPart> parts;
    std::vector<ModelSkin> skins;     // empty for rigid meshes
    std::vector<ModelSocket> sockets; // socket_* nodes (+ synthesized canonical sockets on canonical rigs)
    int vertexCount = 0;
    int triangleCount = 0;
    bool valid = false;

    bool IsSkinned() const { return !skins.empty(); }
    int FindNode(const std::string& name) const
    {
        for (int i = 0; i < (int)nodes.size(); i++)
            if (nodes[i].name == name)
                return i;
        return -1;
    }
    const ModelSocket* FindSocket(const std::string& name) const
    {
        for (const ModelSocket& s : sockets)
            if (s.name == name)
                return &s;
        return nullptr;
    }
};
} // namespace CyberSkate
