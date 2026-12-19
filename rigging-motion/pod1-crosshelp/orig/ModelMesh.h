#pragma once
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

struct ModelPart
{
    std::string name;
    std::vector<ModelVertex> vertices;
    std::vector<std::uint32_t> indices;
};

struct ModelNode
{
    std::string name;
    int parent = -1;
    int part = -1;
    float translation[3] = {0.0f, 0.0f, 0.0f};
    float rotation[4] = {0.0f, 0.0f, 0.0f, 1.0f};
    float scale[3] = {1.0f, 1.0f, 1.0f};
};

struct ModelMesh
{
    std::string path;
    std::vector<ModelNode> nodes;
    std::vector<ModelPart> parts;
    int vertexCount = 0;
    int triangleCount = 0;
    bool valid = false;
};
} // namespace CyberSkate
