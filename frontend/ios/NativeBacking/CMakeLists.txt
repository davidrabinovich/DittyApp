cmake_minimum_required(VERSION 3.20)
project(DittyBacking LANGUAGES C)

add_library(DittyBacking SHARED Sources/DittyBacking/Backing.c)
target_include_directories(DittyBacking PUBLIC Sources/DittyBacking/include)
set_target_properties(DittyBacking PROPERTIES WINDOWS_EXPORT_ALL_SYMBOLS YES)
if(UNIX)
    target_link_libraries(DittyBacking PRIVATE m)
endif()
